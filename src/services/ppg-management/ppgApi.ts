import { File } from 'expo-file-system';
import { ApiResponse } from '@/types/authentication';
import { PresignedUrlRequest } from '@/types/request';
import axiosClient from '@/utils/axiosClient';
import { HealthRecordResponse, PresignedUrlResponse } from '@/types/response';
import { PpgRecordingResult } from './ppgRecorder';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { queryClient } from '@/utils/queryClient';
import i18n from '@/i18n';

/**
 * Lỗi nghiệp vụ: file đã upload thành công lên S3/Backend nhưng mô hình AI
 * từ chối vì chất lượng tín hiệu kém (không cần giữ trong hàng đợi upload lại).
 */
export class PpgAnalysisRejectedError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'PpgAnalysisRejectedError';
    }
}

const isTransientNetworkError = (err: unknown): boolean => {
    const maybeAxios = err as { response?: { status?: number }; code?: string };
    if (!maybeAxios?.response) return true;
    const status = maybeAxios.response.status ?? 0;
    return status === 408 || status === 429 || status >= 500;
};

async function withTransientRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
    let attempt = 0;
    while (true) {
        try {
            return await fn();
        } catch (err) {
            if (attempt >= maxRetries || !isTransientNetworkError(err)) {
                throw err;
            }
            attempt += 1;
            await new Promise((resolve) => setTimeout(resolve, 1200));
        }
    }
}

/**
 * Lấy Presigned URL từ Backend (POST /api/health-records/presigned-url)
 */
const getPresignedUrl = async (file: PresignedUrlRequest): Promise<PresignedUrlResponse> => {
    try {
        const presignedResponse = await withTransientRetry(() =>
            axiosClient.post<ApiResponse<PresignedUrlResponse>>(
                '/api/health-records/presigned-url',
                file
            )
        );
        return presignedResponse.data?.data || presignedResponse.data?.result || (presignedResponse.data as any);
    } catch (err) {
        console.error('Không thể lấy Presigned URL từ Backend:', err);
        throw err;
    }
};

/**
 * Tải trực tiếp nội dung file CSV lên AWS S3 sử dụng Presigned URL (HTTP PUT)
 * Có tích hợp cơ chế tự động thử lại (Retry) khi mạng chập chờn
 */
const uploadFileToS3 = async (uploadUrl: string, fileUri: string, maxRetries = 2): Promise<void> => {
    let attempt = 0;
    while (attempt <= maxRetries) {
        try {
            const file = new File(fileUri);
            
            // Native upload, uploadType: BINARY_CONTENT
            const response = await file.upload(uploadUrl, {
                httpMethod: 'PUT',
                headers: {
                    'Content-Type': 'text/csv',
                },
            });

            if (response.status < 200 || response.status >= 300) {
                throw new Error(i18n.t('health:ppg.uploadFailed', { status: response.status, detail: response.body }));
            }
            return; // Thành công thì thoát hàm
        } catch (err) {
            attempt++;
            console.warn(`[Retry] Lỗi khi upload file CSV lên S3 (Lần ${attempt}/${maxRetries + 1}):`, err);
            if (attempt > maxRetries) {
                throw err; // Hết số lần retry thì báo lỗi ra ngoài
            }
            // Nghỉ 1.5 giây trước khi thử lại
            await new Promise(resolve => setTimeout(resolve, 1500));
        }
    }
};

/**
 * Xác nhận hoàn tất upload với Backend để kích hoạt xử lý AI (POST /api/health-records/{id}/confirm)
 */
const confirmUpload = async (id: string | number): Promise<HealthRecordResponse> => {
    try {
        const response = await withTransientRetry(() =>
            axiosClient.post<ApiResponse<HealthRecordResponse>>(
                `/api/health-records/${id}/confirm`
            )
        );
        return response.data?.data || response.data?.result || (response.data as any);
    } catch (err) {
        console.error('Không thể xác nhận tải lên (confirm) với Backend:', err);
        throw err;
    }
};

/**
 * Lấy thông tin chi tiết một bản ghi sức khỏe (GET /api/health-records/{id})
 */
const getHealthRecord = async (id: string | number): Promise<HealthRecordResponse> => {
    try {
        const response = await axiosClient.get<ApiResponse<HealthRecordResponse>>(
            `/api/health-records/${id}`
        );
        return response.data?.data || response.data?.result || (response.data as any);
    } catch (err) {
        console.error('Không thể lấy thông tin bản ghi từ Backend:', err);
        throw err;
    }
};

/**
 * Luồng xử lý trọn gói: Tự động lấy file CSV ghi nhận được -> xin Presigned URL -> Upload S3 -> Confirm Backend -> Polling chờ AI
 */
export const uploadPpgRecord = async (
    recordingResult: PpgRecordingResult
): Promise<HealthRecordResponse> => {
    try {
        // 1. Kiểm tra file và lấy dung lượng
        const file = new File(recordingResult.uri);
        let fileSize = file.size || 0;

        if (fileSize <= 0) {
            const content = await file.text();
            fileSize = content.length;
        }

        if (fileSize <= 0) {
            throw new Error(i18n.t('health:ppg.emptyFile'));
        }

        // 2. Gọi API lấy presigned URL từ Backend
        const presigned = await getPresignedUrl({
            fileName: recordingResult.fileName,
            fileSize: fileSize,
        });

        if (!presigned || !presigned.uploadUrl || !presigned.recordId) {
            throw new Error(i18n.t('health:ppg.invalidPresignedUrl'));
        }

        // 3. Tải file CSV lên S3
        await uploadFileToS3(presigned.uploadUrl, recordingResult.uri);

        // 4. Xác nhận hoàn tất upload với Backend
        let recordResponse = await confirmUpload(String(presigned.recordId));

        // 5. Polling chờ AI phân tích xong (trạng thái chuyển sang COMPLETED hoặc FAILED)
        const maxAttempts = 30; // 30 lần * 2 giây = 60 giây
        let attempts = 0;
        
        while (recordResponse.status === 'PROCESSING' || recordResponse.status === 'PENDING_UPLOAD') {
            if (attempts >= maxAttempts) {
                console.warn('[PPG] Quá 60s chờ AI, trả về bản ghi PROCESSING để màn chi tiết tiếp tục theo dõi.');
                break;
            }
            // Đợi 2 giây
            await new Promise(resolve => setTimeout(resolve, 2000));
            recordResponse = await getHealthRecord(String(presigned.recordId));
            attempts++;
        }

        // Làm mới cache danh sách và thống kê ngay sau khi có bản ghi mới
        void queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.HEALTH_RECORDS] });
        void queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.HEALTH_STATS] });
        void queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.HEALTH_HISTORY_DATES] });
        void queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.HEALTH_HISTORY_BY_DATE] });

        if (recordResponse.status === 'FAILED') {
            if (recordResponse.failureCode === 'POOR_SIGNAL') {
                throw new PpgAnalysisRejectedError(i18n.t('health:ppg.analysisPoorSignal'));
            }
            if (recordResponse.failureCode === 'INVALID_DATA') {
                throw new PpgAnalysisRejectedError(i18n.t('health:ppg.analysisFailed'));
            }
            // SYSTEM_ERROR hoặc không có mã lỗi: ném lỗi thường để giữ file CSV trong pendingPpgStore cho phép thử lại
            throw new Error(i18n.t('health:ppg.analysisSystemError'));
        }

        return recordResponse;
    } catch (err) {
        console.error('Lỗi trong quy trình upload và confirm hồ sơ PPG:', err);
        throw err;
    }
};