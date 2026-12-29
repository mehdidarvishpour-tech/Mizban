import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Edit3,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { SystemUser, UserRole } from '../types/restaurant';
import {
  formatDateTime,
  formatNumber,
  formatToman,
  USER_ROLE_LABELS,
  VOID_STATUS_LABELS,
} from '../utils/format';
import { DEFAULT_PERMS_BY_ROLE, PERMISSION_LABELS } from '../utils/permissions';

type TabId = 'voids' | 'users' | 'audit';

export function UsersAndAuditView() {
  const {
    db,
    activeUser,
    saveUserWithPassword,
    deleteUser,
    requestOrderVoid,
    reviewVoidRequest,
    notify,
  } = useRestaurant();

  const [tab, setTab] = useState<TabId>('voids');
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | undefined>(undefined);
  const [savingUser, setSavingUser] = useState(false);
  const [userFormError, setUserFormError] = useState<string | null>(null);
  const [userForm, setUserForm] = useState({
    fullName: '',
    username: '',
    role: 'cashier' as UserRole,
    password: '',
    pinCode: '',
    active: true,
    permissions: DEFAULT_PERMS_BY_ROLE.cashier,
  });

  // Void request modal (from orders table)
  const [voidTargetOrderId, setVoidTargetOrderId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('');

  const pendingVoids = useMemo(
    () => db.voidRequests.filter((v) => v.status === 'pending'),
    [db.voidRequests]
  );

  const activeOrders = useMemo(
    () => db.orders.filter((o) => o.status !== 'cancelled').slice(0, 15),
    [db.orders]
  );

  const openNewUser = () => {
    setEditingUserId(undefined);
    setUserFormError(null);
    setUserForm({
      fullName: '',
      username: '',
      role: 'cashier',
      password: '',
      pinCode: '',
      active: true,
      permissions: { ...DEFAULT_PERMS_BY_ROLE.cashier },
    });
    setUserModalOpen(true);
  };

  const openEditUser = (u: SystemUser) => {
    setEditingUserId(u.id);
    setUserFormError(null);
    setUserForm({
      fullName: u.fullName,
      username: u.username,
      role: u.role,
      password: '',
      pinCode: '',
      active: u.active,
      permissions: { ...u.permissions },
    });
    setUserModalOpen(true);
  };

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserFormError(null);
    if (!userForm.fullName.trim() || !userForm.username.trim()) {
      setUserFormError('نام کامل و نام کاربری الزامی است.');
      return;
    }
    if (!editingUserId && userForm.password.length < 4) {
      setUserFormError('برای کاربر جدید حداقل ۴ کاراکتر رمز عبور وارد کنید.');
      return;
    }
    setSavingUser(true);
    try {
      const res = await saveUserWithPassword({
        id: editingUserId,
        fullName: userForm.fullName.trim(),
        username: userForm.username.trim(),
        role: userForm.role,
        password: userForm.password || undefined,
        pinCode: userForm.pinCode || undefined,
        active: userForm.active,
        permissions: userForm.permissions,
      });
      if (!res.ok) {
        setUserFormError(res.error || 'خطا در ذخیره اطلاعات کاربر.');
        return;
      }
      setUserModalOpen(false);
    } finally {
      setSavingUser(false);
    }
  };

  const handleSubmitVoidRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTargetOrderId) return;
    requestOrderVoid(voidTargetOrderId, voidReason);
    setVoidTargetOrderId(null);
    setVoidReason('');
  };

  return (
    <div className="space-y-6">
      {/* KPI & Active User Banner */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500">کاربر فعال سیستم</div>
              <div className="text-sm font-bold text-slate-900 truncate">
                {activeUser.fullName} · {USER_ROLE_LABELS[activeUser.role]}
              </div>
              <div className="text-[11px] mt-0.5 text-slate-500">
                {activeUser.permissions.canApproveVoid
                  ? 'دارای مجوز تأیید ابطال و حذف فاکتور'
                  : 'حذف مستقیم فاکتور مسدود است (نیازمند تأیید مدیریت)'}
              </div>
            </div>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">درخواست‌های ابطال منتظر تأیید</div>
          <div className={`mt-1.5 text-xl font-extrabold tabular-nums ${pendingVoids.length > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
            {formatNumber(pendingVoids.length)} فاکتور
          </div>
          <div className="text-[11px] text-slate-400 mt-1">سیاست منع حذف مستقیم توسط کاربر</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">کاربران تعریف‌شده</div>
          <div className="mt-1.5 text-xl font-extrabold text-slate-900 tabular-nums">
            {formatNumber(db.users.length)} نفر
          </div>
          <div className="text-[11px] text-slate-400 mt-1">{formatNumber(db.auditLogs.length)} رویداد ثبت‌شده</div>
        </div>
      </div>

      {/* Tabs & Primary Action */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            {
              id: 'voids' as TabId,
              label: `تأیید ابطال فاکتورها${pendingVoids.length ? ` (${formatNumber(pendingVoids.length)})` : ''}`,
              icon: ShieldCheck,
            },
            { id: 'users' as TabId, label: 'کاربران و سطوح دسترسی', icon: Users },
            { id: 'audit' as TabId, label: 'گزارش وقایع و کنترل سیستمی', icon: ClipboardList },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  tab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
        {tab === 'users' && (
          <button
            onClick={openNewUser}
            disabled={!activeUser.permissions.canManageUsers}
            className="h-9 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            تعریف کاربر جدید
          </button>
        )}
      </div>

      {/* TAB 1: VOID APPROVAL QUEUE & INVOICE LIST */}
      {tab === 'voids' && (
        <div className="space-y-6">
          {/* Pending & Past Void Requests */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900">صف درخواست‌های ابطال و حذف فاکتور</h3>
              <span className="text-[11px] text-slate-500">
                {activeUser.permissions.canApproveVoid
                  ? 'شما می‌توانید درخواست‌ها را تأیید یا رد کنید.'
                  : 'فقط کاربر دارای دسترسی مدیریت قادر به تأیید ابطال است.'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-3 px-4 font-semibold">شماره فاکتور</th>
                    <th className="py-3 px-4 font-semibold">مبلغ</th>
                    <th className="py-3 px-4 font-semibold">درخواست‌کننده</th>
                    <th className="py-3 px-4 font-semibold">علت درخواست</th>
                    <th className="py-3 px-4 font-semibold">وضعیت</th>
                    <th className="py-3 px-4 font-semibold">اقدام مدیریت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {db.voidRequests.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        درخواست ابطالی ثبت نشده است.
                      </td>
                    </tr>
                  ) : (
                    db.voidRequests.map((vr) => (
                      <tr key={vr.id} className={vr.status === 'pending' ? 'bg-amber-50/40' : ''}>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono font-bold text-slate-900">#{vr.orderNumber}</div>
                          <div className="text-[11px] text-slate-500">{vr.customerName || 'مشتری حضوری'}</div>
                        </td>
                        <td className="py-3 px-4 font-bold tabular-nums text-slate-900 whitespace-nowrap">
                          {formatToman(vr.orderTotal)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-semibold text-slate-800">{vr.requestedBy}</div>
                          <div className="text-[11px] text-slate-500">{formatDateTime(vr.requestedAt)}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 max-w-xs">{vr.reason}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`font-bold ${
                              vr.status === 'approved'
                                ? 'text-emerald-700'
                                : vr.status === 'rejected'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {VOID_STATUS_LABELS[vr.status]}
                          </span>
                          {vr.reviewedBy && (
                            <div className="text-[10px] text-slate-400 mt-0.5">بررسی: {vr.reviewedBy}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {vr.status === 'pending' ? (
                            activeUser.permissions.canApproveVoid ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  onClick={() => reviewVoidRequest(vr.id, true, 'تأیید ابطال توسط مدیریت')}
                                  className="h-8 px-2.5 text-[11px] font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  تأیید ابطال
                                </button>
                                <button
                                  onClick={() => reviewVoidRequest(vr.id, false, 'رد توسط مدیریت')}
                                  className="h-8 px-2.5 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  رد
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">نیازمند دسترسی مدیریت</span>
                            )
                          ) : (
                            <span className="text-[11px] text-slate-400">بایگانی‌شده</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Active Orders — Request Void (NO Direct Delete) */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h3 className="text-xs font-bold text-slate-900">فاکتورهای فعال (جهت ثبت درخواست ابطال استاندارد)</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                طبق استاندارد سیستمی، هیچ کاربری امکان حذف مستقیم فاکتور را ندارد؛ تنها پس از ثبت درخواست و تأیید مدیریت، سند معکوس صادر و مواد اولیه به انبار بازگردانده می‌شوند.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">فاکتور</th>
                    <th className="py-2.5 px-4 font-semibold">مشتری</th>
                    <th className="py-2.5 px-4 font-semibold">مبلغ نهایی</th>
                    <th className="py-2.5 px-4 font-semibold">زمان ثبت</th>
                    <th className="py-2.5 px-4 font-semibold">درخواست ابطال</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeOrders.map((o) => {
                    const hasPending = db.voidRequests.some((v) => v.orderId === o.id && v.status === 'pending');
                    return (
                      <tr key={o.id} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-4 font-mono font-bold text-slate-900">#{o.orderNumber}</td>
                        <td className="py-2.5 px-4 text-slate-700">{o.customerName || 'مشتری حضوری'}</td>
                        <td className="py-2.5 px-4 font-bold tabular-nums">{formatToman(o.total)}</td>
                        <td className="py-2.5 px-4 text-slate-500">{formatDateTime(o.createdAt)}</td>
                        <td className="py-2.5 px-4">
                          {hasPending ? (
                            <span className="text-[11px] font-semibold text-amber-700">در صف تأیید مدیریت</span>
                          ) : (
                            <button
                              onClick={() => {
                                setVoidTargetOrderId(o.id);
                                setVoidReason('');
                              }}
                              className="h-7 px-3 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-md cursor-pointer"
                            >
                              درخواست ابطال با تأیید مدیر
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USERS & RBAC */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {db.users.map((u) => {
            const isCurrent = u.id === activeUser.id;
            const permCount = Object.values(u.permissions).filter(Boolean).length;
            return (
              <div
                key={u.id}
                className={`bg-white border rounded-xl p-5 space-y-3 ${
                  isCurrent ? 'border-teal-600' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{u.fullName}</span>
                      {isCurrent && (
                        <span className="text-[11px] font-bold text-teal-700">· کاربر فعلی</span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {USER_ROLE_LABELS[u.role]} · <span className="font-mono" dir="ltr">@{u.username}</span>
                      {u.lastLoginAt && ` · آخرین ورود: ${formatDateTime(u.lastLoginAt)}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {activeUser.permissions.canManageUsers && (
                      <>
                        <button
                          onClick={() => openEditUser(u)}
                          title="ویرایش کاربر و رمز"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {!isCurrent && db.users.length > 1 && (
                          <button
                            onClick={() => deleteUser(u.id)}
                            title="حذف کاربر"
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span>
                    دسترسی‌های فعال ({formatNumber(permCount)} از {formatNumber(PERMISSION_LABELS.length)}):{' '}
                    {PERMISSION_LABELS.filter((p) => u.permissions[p.key])
                      .map((p) => p.label.split(' ')[0] + ' ' + (p.label.split(' ')[1] || ''))
                      .join(' · ') || 'فقط ثبت سفارش صندوق'}
                  </span>
                  <span className={u.active ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                    {u.active ? 'فعال در SQL' : 'غیرفعال'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: AUDIT LOG */}
      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">زمان</th>
                  <th className="py-3 px-4 font-semibold">کاربر</th>
                  <th className="py-3 px-4 font-semibold">عملیات</th>
                  <th className="py-3 px-4 font-semibold">بخش / سند</th>
                  <th className="py-3 px-4 font-semibold">جزئیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">{formatDateTime(log.createdAt)}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {log.actorName} <span className="text-[10px] font-normal text-slate-400">({USER_ROLE_LABELS[log.actorRole]})</span>
                    </td>
                    <td className="py-2.5 px-4 font-bold text-teal-800 whitespace-nowrap">{log.action}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700 whitespace-nowrap">{log.entity}</td>
                    <td className="py-2.5 px-4 text-slate-600">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* USER EDIT / CREATE MODAL */}
      {userModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={saveUser} className="bg-white rounded-xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold text-slate-900">{editingUserId ? 'ویرایش کاربر و دسترسی' : 'تعریف کاربر جدید'}</h3>
              <button type="button" onClick={() => setUserModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              {userFormError && (
                <div className="px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800 font-semibold">
                  {userFormError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">نام و نام خانوادگی</label>
                  <input required value={userForm.fullName} onChange={(e) => setUserForm((f) => ({ ...f, fullName: e.target.value }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">نام کاربری</label>
                  <input required dir="ltr" value={userForm.username} onChange={(e) => setUserForm((f) => ({ ...f, username: e.target.value }))} className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">نقش سازمانی</label>
                  <select
                    value={userForm.role}
                    onChange={(e) => {
                      const role = e.target.value as UserRole;
                      setUserForm((f) => ({ ...f, role, permissions: { ...DEFAULT_PERMS_BY_ROLE[role] } }));
                    }}
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                  >
                    {(Object.keys(USER_ROLE_LABELS) as UserRole[]).map((r) => (
                      <option key={r} value={r}>{USER_ROLE_LABELS[r]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {editingUserId ? 'رمز عبور جدید (اختیاری)' : 'رمز عبور'}
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    required={!editingUserId}
                    placeholder={editingUserId ? 'بدون تغییر' : 'حداقل ۴ کاراکتر'}
                    value={userForm.password}
                    onChange={(e) => setUserForm((f) => ({ ...f, password: e.target.value }))}
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {editingUserId ? 'کد پین جدید (اختیاری)' : 'کد پین ورود سریع'}
                  </label>
                  <input
                    dir="ltr"
                    inputMode="numeric"
                    placeholder={editingUserId ? 'بدون تغییر' : '۴ تا ۸ رقم'}
                    value={userForm.pinCode}
                    onChange={(e) => setUserForm((f) => ({ ...f, pinCode: e.target.value.replace(/\D/g, '').slice(0, 8) }))}
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <label className="flex items-center gap-2.5 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={userForm.active}
                    onChange={(e) => setUserForm((f) => ({ ...f, active: e.target.checked }))}
                    className="accent-teal-700 w-4 h-4 rounded"
                  />
                  <span className="font-semibold text-slate-700">حساب کاربری فعال باشد</span>
                </label>
              </div>
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="font-bold text-slate-800">دسترسی‌های مجاز</div>
                {PERMISSION_LABELS.map((p) => (
                  <label key={p.key} className="flex items-center gap-2.5 py-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={userForm.permissions[p.key]}
                      onChange={(e) =>
                        setUserForm((f) => ({
                          ...f,
                          permissions: { ...f.permissions, [p.key]: e.target.checked },
                        }))
                      }
                      className="accent-teal-700 w-4 h-4 rounded"
                    />
                    <span className="text-slate-700">{p.label}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
              <button type="button" onClick={() => setUserModalOpen(false)} className="h-9 px-4 text-xs font-semibold bg-white border border-slate-200 rounded-lg cursor-pointer">انصراف</button>
              <button type="submit" disabled={savingUser} className="h-9 px-5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg cursor-pointer">
                {savingUser ? 'در حال ذخیره...' : 'ذخیره در SQL'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* VOID REQUEST MODAL */}
      {voidTargetOrderId && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmitVoidRequest} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-5 space-y-4 text-xs shadow-2xl">
            <h3 className="text-sm font-bold text-slate-900">ثبت درخواست ابطال فاکتور</h3>
            <p className="text-slate-500">
              این فاکتور مستقیماً حذف نمی‌شود و پس از ثبت علت، در صف تأیید مدیریت قرار می‌گیرد.
            </p>
            <textarea
              required
              rows={3}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="علت دقیق درخواست ابطال را بنویسید..."
              className="w-full p-3 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setVoidTargetOrderId(null)} className="h-9 px-4 font-semibold bg-slate-100 rounded-lg cursor-pointer">انصراف</button>
              <button type="submit" className="h-9 px-5 font-bold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer">ارسال جهت تأیید مدیریت</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
