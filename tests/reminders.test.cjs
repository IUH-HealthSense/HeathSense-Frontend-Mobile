const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname,'..');
function harness() {
  const cache = new Map(), values = new Map(), pending = new Map(), alarms = new Map(), displayed = new Map(), cancelled = [], sent = [];
  const memory = { getString: key => values.get(key),getBoolean: key => values.get(key),getNumber: key => values.get(key),
    set: (key,value) => values.set(key,value),remove: key => values.delete(key) };
  let allowed = true, exact = true, offline = false;
  let schedules = [], states = [], due = [];
  const eventType = { DELIVERED: 1,ACTION_PRESS: 2,PRESS: 3 };
  const native = {
    getNotificationSettings: async () => ({ authorizationStatus: allowed ? 1 : 0,android: { alarm: exact ? 1 : 0 } }),
    requestPermission: async () => ({ authorizationStatus: allowed ? 1 : 0,android: { alarm: exact ? 1 : 0 } }),
    getChannel: async () => null,createChannel: async () => 'channel',
    getTriggerNotificationIds: async () => [...pending.keys()],
    getTriggerNotifications: async () => [...pending.values()],
    getDisplayedNotifications: async () => [...displayed.values()].map(notification => ({ id: notification.id,notification })),
    cancelNotification: async id => { cancelled.push(id); pending.delete(id); alarms.delete(id); displayed.delete(id); },
    createTriggerNotification: async (notification,trigger) => { pending.set(notification.id,{ notification,trigger }); alarms.set(notification.id,trigger); return notification.id; },
    displayNotification: async notification => { displayed.set(notification.id,notification); return notification.id; },
  };
  const api = {
    mobileState: async () => { if (offline) throw new Error('offline'); return { schedules,states,due }; },
    mobileAction: async input => { sent.push(input); if (offline) throw new Error('offline');
      return { id: 'row',...input,status: input.action === 'SEEN' ? 'SEEN' : 'SNOOZED',
        snoozeUntil: input.action === 'SNOOZE' ? new Date(Date.parse(input.actionAt)+600000).toISOString() : null }; },
  };
  const mocks = {
    '@notifee/react-native': { __esModule: true,default: native,EventType: eventType,TriggerType: { TIMESTAMP: 0 },
      AlarmType: { SET_EXACT_AND_ALLOW_WHILE_IDLE: 3 },AndroidImportance: { HIGH: 4 },
      AndroidNotificationSetting: { ENABLED: 1 },AndroidVisibility: { PRIVATE: 0 },AuthorizationStatus: { AUTHORIZED: 1 } },
    'react-native': { Platform: { OS: 'android' } },
    'react-native-mmkv': { createMMKV: () => memory },
    '@/i18n': { __esModule: true,default: { t: key => key },currentLanguage: () => 'vi' },
    'axios': { isAxiosError: error => Boolean(error.response) },
    './reminderApi': { reminderApi: api },
  };
  function load(file) {
    const absolute = path.resolve(root,file);
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const module = { exports: {} }; cache.set(absolute,module);
    const code = ts.transpileModule(fs.readFileSync(absolute,'utf8'),{ compilerOptions: {
      module: ts.ModuleKind.CommonJS,target: ts.ScriptTarget.ES2022,esModuleInterop: true } }).outputText;
    const requireLocal = name => {
      if (mocks[name]) return mocks[name];
      if (name.startsWith('.')) return load(path.relative(root,path.resolve(path.dirname(absolute),name+'.ts')));
      throw new Error('Unexpected import: '+name);
    };
    vm.runInNewContext(code,{ exports: module.exports,module,require: requireLocal,console,Date,Map,Set,Promise },{ filename: absolute });
    return module.exports;
  }
  const plan = load('src/services/reminders/reminderPlan.ts');
  const storage = load('src/services/reminders/reminderStorage.ts').reminderStorage;
  const notifications = load('src/services/reminders/reminderNative.ts');
  const runtime = load('src/services/reminders/reminderRuntime.ts');
  return { plan,storage,notifications,runtime,pending,alarms,displayed,cancelled,sent,eventType,
    configure: input => { if ('allowed' in input) allowed=input.allowed;if ('exact' in input) exact=input.exact;
      if ('offline' in input) offline=input.offline;if (input.schedules) schedules=input.schedules;
      if (input.states) states=input.states;if (input.due) due=input.due; } };
}
const schedule = { id: 'schedule-1',title: 'Morning',time: '08:00:00',weekdays: [1,2,3,4,5,6,7],enabled: true,nextRunAt: null };
function notice(h) {
  const scheduledAt=new Date(Date.now()-10000).toISOString();
  return { id: h.plan.noticeId('42',schedule.id,scheduledAt),userId: '42',reminderId: schedule.id,scheduledAt,fireAt: Date.parse(scheduledAt),round: 0 };
}
function event(h,item,action='reminder-snooze') {
  return { type: h.eventType.ACTION_PRESS,detail: { notification: { id: item.id,data: item },pressAction: { id: action } } };
}
test('resume recreates OS alarms even when Notifee still has persisted trigger rows',async() => {
  const h=harness();h.storage.bind('42');h.storage.setEnabled('42',true);
  await h.notifications.reconcileReminderNotifications('42',[schedule]);
  const count=h.pending.size;assert.ok(count>0);
  h.alarms.clear();
  await h.notifications.reconcileReminderNotifications('42',[schedule]);assert.equal(h.alarms.size,0);
  await h.notifications.reconcileReminderNotifications('42',[schedule],true);
  assert.equal(h.alarms.size,count);assert.equal(h.pending.size,count);
});
test('an offline relaunch restores cached alarms before requesting the backend',async() => {
  const h=harness();h.storage.bind('42');h.storage.setEnabled('42',true);h.storage.setSchedules('42',[schedule]);
  await h.notifications.reconcileReminderNotifications('42',[schedule]);h.alarms.clear();h.configure({offline:true});
  await assert.rejects(h.runtime.syncMobileReminders('42',true),/offline/);
  assert.ok(h.alarms.size>0);assert.equal(h.alarms.size,h.pending.size);
});
test('a foreground resume never rearms a logged-out account',async() => {
  const h=harness();h.storage.bind('other');h.storage.setEnabled('42',true);h.storage.setSchedules('42',[schedule]);
  await h.runtime.syncMobileReminders('42',true);assert.equal(h.alarms.size,0);
});
test('a slow device clock is compensated without changing the canonical schedule identity',async() => {
  const h=harness();h.storage.bind('42');h.storage.setEnabled('42',true);h.storage.setClockOffset(240000);
  const scheduledAt=new Date(h.storage.now()+120000).toISOString();
  const item={...notice(h),scheduledAt,fireAt:Date.parse(scheduledAt)};
  item.id=h.plan.noticeId('42',item.reminderId,scheduledAt);
  const before=Date.now();await h.notifications.scheduleNotice(item,true);
  const native=h.pending.get(item.id);
  assert.ok(native.trigger.timestamp>=before+120000&&native.trigger.timestamp<Date.now()+120001);
  assert.equal(native.notification.data.scheduledAt,scheduledAt);
});
test('a fast device clock is compensated in the opposite direction',async() => {
  const h=harness();h.storage.bind('42');h.storage.setEnabled('42',true);h.storage.setClockOffset(-240000);
  const item={...notice(h),fireAt:h.storage.now()+120000};
  const before=Date.now();await h.notifications.scheduleNotice(item,true);
  assert.ok(h.pending.get(item.id).trigger.timestamp>=before+120000);
  assert.ok(h.pending.get(item.id).trigger.timestamp<Date.now()+120001);
});
test('offline snooze records server time but schedules ten real minutes on the device',async() => {
  const h=harness();h.storage.bind('42');h.storage.setEnabled('42',true);h.storage.setClockOffset(240000);
  h.storage.setSchedules('42',[schedule]);h.configure({offline:true});
  const item={...notice(h),fireAt:h.storage.now()-10000,scheduledAt:new Date(h.storage.now()-10000).toISOString()};
  item.id=h.plan.noticeId('42',item.reminderId,item.scheduledAt);
  const before=Date.now();await h.runtime.handleReminderEvent(event(h,item));
  const queued=h.storage.outbox('42')[0];
  assert.ok(Date.parse(queued.input.actionAt)>=before+240000);
  const snooze=h.storage.snoozes('42')[0];
  assert.ok(h.pending.get(snooze.id).trigger.timestamp>=before+600000);
  assert.ok(h.pending.get(snooze.id).trigger.timestamp<Date.now()+600001);
});
test('retired thirty-second diagnostic alarms are removed without touching BLE alarms',async() => {
  const h=harness();h.storage.bind('42');h.storage.setEnabled('42',true);
  const id='hs-reminder-test:42:test';
  h.pending.set(id,{ notification:{ id },trigger:{} });
  h.pending.set('ble',{ notification:{ id:'ble' },trigger:{} });
  await h.notifications.reconcileReminderNotifications('42',[schedule]);
  assert.ok(!h.pending.has(id));assert.ok(h.pending.has('ble'));
});
test('calendar uses Vietnam time and selected weekdays',() => {
  const h=harness(), now=Date.parse('2026-12-07T00:00:00Z');
  const plan=h.plan.buildReminderPlan('42',[{ ...schedule,weekdays: [1] }],now);
  assert.equal(plan[0].scheduledAt,'2026-12-07T01:00:00.000Z');
  assert.equal(plan[1].scheduledAt,'2026-12-14T01:00:00.000Z');
});
test('a due minute is not scheduled twice; disabled schedules are omitted',() => {
  const h=harness(), now=Date.parse('2026-12-07T01:00:00Z');
  const plan=h.plan.buildReminderPlan('42',[schedule,{ ...schedule,id:'disabled',enabled:false }],now);
  assert.equal(plan[0].scheduledAt,'2026-12-08T01:00:00.000Z');
  assert.ok(plan.every(item=>item.reminderId===schedule.id));
});
test('rolling plan is sorted and bounded; foreign/disabled snoozes are rejected',() => {
  const h=harness(), now=Date.now();
  const schedules=Array.from({length:20},(_,i)=>({ ...schedule,id:'schedule-'+i }));
  const plan=h.plan.buildReminderPlan('42',schedules,now,[{ ...notice(h),userId:'other',fireAt:now+5000 }],40);
  assert.equal(plan.length,40);assert.ok(plan.every(item=>item.userId==='42'));
  assert.ok(plan.every((item,i)=>!i||item.fireAt>=plan[i-1].fireAt));
});
test('native reconciliation preserves BLE/workout notifications and trigger capacity',async() => {
  const h=harness();h.storage.bind('42');h.storage.setEnabled('42',true);
  for(let i=0;i<15;i++)h.pending.set('ble-'+i,{ notification:{id:'ble-'+i},trigger:{} });
  await h.notifications.reconcileReminderNotifications('42',Array.from({length:20},(_,i)=>({ ...schedule,id:'s-'+i })));
  assert.equal(h.pending.size,48);assert.equal(h.cancelled.filter(id=>id.startsWith('ble-')).length,0);
});
test('permission denied schedules nothing and removes only reminder alarms',async() => {
  const h=harness();h.storage.bind('42');h.storage.setEnabled('42',true);h.configure({allowed:false});
  h.pending.set('hs-reminder:old',{notification:{id:'hs-reminder:old'},trigger:{}});
  h.pending.set('ble',{notification:{id:'ble'},trigger:{}});
  await h.notifications.reconcileReminderNotifications('42',[schedule]);
  assert.equal(h.pending.size,1);assert.ok(h.pending.has('ble'));
});
test('exact-alarm permission changes recreate trigger scheduling mode',async() => {
  const h=harness();h.storage.bind('42');h.storage.setEnabled('42',true);
  h.configure({exact:false});await h.notifications.reconcileReminderNotifications('42',[schedule]);
  assert.equal([...h.pending.values()][0].trigger.alarmManager,undefined);
  h.configure({exact:true});await h.notifications.reconcileReminderNotifications('42',[schedule]);
  assert.equal([...h.pending.values()][0].trigger.alarmManager.type,3);
});
test('replaying a delivered reminder does not display another notification',async() => {
  const h=harness();h.storage.bind('42');h.storage.setEnabled('42',true);const item=notice(h);
  await h.notifications.displayDueReminder(item);assert.equal(h.displayed.size,1);
  h.displayed.clear();await h.notifications.displayDueReminder(item);assert.equal(h.displayed.size,0);
});
test('offline snooze is scheduled locally and retried without extending its original timestamp',async() => {
  const h=harness();h.storage.bind('42');h.storage.setEnabled('42',true);h.storage.setSchedules('42',[schedule]);
  h.configure({offline:true,schedules:[schedule]});const item=notice(h);
  const before=Date.now();await h.runtime.handleReminderEvent(event(h,item));
  const pending=h.storage.outbox('42')[0];assert.ok(pending);
  const snooze=h.storage.snoozes('42')[0];assert.equal(snooze.round,1);
  assert.ok(snooze.fireAt>=before+600000&&snooze.fireAt<Date.now()+600001);
  h.configure({offline:false});await h.runtime.syncMobileReminders('42');
  assert.equal(h.storage.outbox('42').length,0);
  assert.equal(h.sent[0].actionAt,h.sent[1].actionAt);
});
test('logout invalidates ownership immediately and keeps unrelated notifications',async() => {
  const h=harness();h.storage.bind('42');h.storage.setEnabled('42',true);
  await h.notifications.reconcileReminderNotifications('42',[schedule]);
  h.pending.set('ble',{notification:{id:'ble'},trigger:{}});
  h.notifications.revokeReminderNotifications();assert.equal(h.storage.owner(),null);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.pending.size,1);assert.ok(h.pending.has('ble'));
  await h.notifications.scheduleNotice({ ...notice(h),fireAt:Date.now()+600000 },true);
  assert.equal(h.pending.size,1);
});
test('notification actions belonging to another account never call the API',async() => {
  const h=harness();h.storage.bind('different');await h.runtime.handleReminderEvent(event(h,notice(h)));
  assert.equal(h.sent.length,0);assert.equal(h.storage.outbox('42').length,0);
});
test('editing/deleting a schedule removes its local alarms',async() => {
  const h=harness();h.storage.bind('42');h.storage.setEnabled('42',true);
  await h.notifications.reconcileReminderNotifications('42',[schedule]);assert.ok(h.pending.size>0);
  await h.notifications.reconcileReminderNotifications('42',[]);assert.equal(h.pending.size,0);
});
test('a server-rejected snooze removes its newly created local alarm',async() => {
  const h=harness();h.storage.bind('42');h.storage.setEnabled('42',true);h.storage.setSchedules('42',[schedule]);
  h.configure({offline:true});const item=notice(h);await h.runtime.handleReminderEvent(event(h,item));
  h.configure({offline:false,states:[{ ...item,id:'row',status:'SEEN',snoozeUntil:null }],schedules:[schedule]});
  await h.runtime.syncMobileReminders('42');assert.equal(h.storage.snoozes('42').length,0);
  assert.ok(![...h.pending.values()].some(row=>row.notification.data.round==='1'));
});

