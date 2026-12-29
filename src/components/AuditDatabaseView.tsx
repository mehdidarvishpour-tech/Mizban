import { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  Database,
  Download,
  Edit3,
  Play,
  Plus,
  RefreshCw,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import type { AuditSyncRule, AuditSyncScope, WorkbenchDocKind } from '../types/restaurant';
import { generateAuditSqlExport, loadAuditPayload } from '../utils/auditStorage';
import {
  formatDateTime,
  formatNumber,
  formatToman,
  WORKBENCH_KIND_LABELS,
} from '../utils/format';

const ALL_KINDS: WorkbenchDocKind[] = [
  'journal_entry',
  'order',
  'treasury_voucher',
  'warehouse_doc',
  'purchase_order',
  'tax_invoice',
];

const SCOPE_LABELS: Record<AuditSyncScope, string> = {
  all: 'همه اسناد (فعال و مخفی)',
  visible_only: 'فقط اسناد فعال در سیستم مالی',
  hidden_only: 'فقط اسناد مخفی‌شده کارتابل',
};

export function AuditDatabaseView() {
  const {
    db,
    createAuditDatabase,
    deleteAuditDatabase,
    transferDocumentsToAuditDb,
    upsertAuditSyncRule,
    toggleAuditSyncRule,
    deleteAuditSyncRule,
    runAuditSyncRules,
    pullDocumentsFromAuditDb,
    notify,
  } = useRestaurant();

  const [tab, setTab] = useState<'rules' | 'transfer' | 'history'>('rules');
  const [selectedDbId, setSelectedDbId] = useState<string>(db.auditDatabases[0]?.id || '');
  const [refreshTick, setRefreshTick] = useState(0);

  // Create new audit DB modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newFiscalYear, setNewFiscalYear] = useState('1405');
  const [newBranchId, setNewBranchId] = useState(db.branches[0]?.id || '');
  const [newDesc, setNewDesc] = useState('');

  // Create / Edit Sync Rule modal
  const [ruleOpen, setRuleOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | undefined>(undefined);
  const [ruleName, setRuleName] = useState('');
  const [ruleTargetDbId, setRuleTargetDbId] = useState(db.auditDatabases[0]?.id || '');
  const [ruleKinds, setRuleKinds] = useState<WorkbenchDocKind[]>(ALL_KINDS);
  const [ruleMode, setRuleMode] = useState<'copy' | 'move'>('copy');
  const [ruleScope, setRuleScope] = useState<AuditSyncScope>('all');
  const [ruleBranchId, setRuleBranchId] = useState('');
  const [ruleMinAmount, setRuleMinAmount] = useState('');
  const [ruleAutoOnCreate, setRuleAutoOnCreate] = useState(true);

  // Manual push / pull panel
  const [transferKind, setTransferKind] = useState<WorkbenchDocKind>('journal_entry');
  const [transferMode, setTransferMode] = useState<'copy' | 'move'>('copy');
  const [transferNote, setTransferNote] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pullMode, setPullMode] = useState<'copy' | 'move'>('copy');

  const selectedProfile = useMemo(
    () => db.auditDatabases.find((a) => a.id === selectedDbId) || db.auditDatabases[0],
    [db.auditDatabases, selectedDbId]
  );

  const selectedPayload = useMemo(
    () => (selectedProfile ? loadAuditPayload(selectedProfile) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedProfile, refreshTick, db.auditTransfers.length]
  );

  const sourceDocs = useMemo(() => {
    switch (transferKind) {
      case 'journal_entry':
        return db.journalEntries.map((x) => ({
          id: x.id,
          number: x.entryNumber,
          date: x.date,
          label: x.description,
          amount: x.lines.reduce((s, l) => s + l.debit, 0),
          isHidden: Boolean(x.isHidden),
        }));
      case 'order':
        return db.orders.map((x) => ({
          id: x.id,
          number: x.orderNumber,
          date: x.createdAt.slice(0, 10),
          label: x.customerName || 'مشتری حضوری',
          amount: x.total,
          isHidden: Boolean(x.isHidden),
        }));
      case 'treasury_voucher':
        return db.treasuryVouchers.map((x) => ({
          id: x.id,
          number: x.voucherNumber,
          date: x.date,
          label: `${x.partyName} — ${x.description}`,
          amount: x.amount,
          isHidden: Boolean(x.isHidden),
        }));
      case 'warehouse_doc':
        return db.warehouseDocs.map((x) => ({
          id: x.id,
          number: x.docNumber,
          date: x.date,
          label: x.reason,
          amount: x.totalValue,
          isHidden: Boolean(x.isHidden),
        }));
      case 'purchase_order':
        return db.purchaseOrders.map((x) => ({
          id: x.id,
          number: x.poNumber,
          date: x.date,
          label: x.supplierName,
          amount: x.totalAmount,
          isHidden: Boolean(x.isHidden),
        }));
      case 'tax_invoice':
        return db.taxInvoices.map((x) => ({
          id: x.id,
          number: x.invoiceSerial,
          date: x.date,
          label: x.buyerName,
          amount: x.totalAmount,
          isHidden: Boolean(x.isHidden),
        }));
    }
  }, [db, transferKind]);

  const secondaryCountForKind = useMemo(() => {
    if (!selectedPayload) return 0;
    switch (transferKind) {
      case 'journal_entry': return selectedPayload.journalEntries.length;
      case 'order': return selectedPayload.orders.length;
      case 'treasury_voucher': return selectedPayload.treasuryVouchers.length;
      case 'warehouse_doc': return selectedPayload.warehouseDocs.length;
      case 'purchase_order': return selectedPayload.purchaseOrders.length;
      case 'tax_invoice': return selectedPayload.taxInvoices.length;
    }
  }, [selectedPayload, transferKind]);

  const activeRulesCount = db.auditSyncRules.filter((r) => r.active).length;
  const autoTransfersCount = db.auditTransfers.filter((t) => t.isAutomatic).length;

  const totalTransferredInSelected = selectedPayload
    ? selectedPayload.journalEntries.length +
      selectedPayload.orders.length +
      selectedPayload.treasuryVouchers.length +
      selectedPayload.warehouseDocs.length +
      selectedPayload.purchaseOrders.length +
      selectedPayload.taxInvoices.length
    : 0;

  const handleCreateDb = () => {
    if (!newName.trim() || !newCode.trim()) {
      notify('نام و کد بانک اطلاعاتی الزامی است.', 'warning');
      return;
    }
    const created = createAuditDatabase({
      name: newName.trim(),
      code: newCode.trim().toUpperCase(),
      fiscalYear: newFiscalYear.trim() || '1405',
      branchId: newBranchId || undefined,
      description: newDesc.trim() || undefined,
    });
    setSelectedDbId(created.id);
    setCreateOpen(false);
    setNewName('');
    setNewCode('');
    setNewDesc('');
  };

  const openNewRuleModal = () => {
    setEditingRuleId(undefined);
    setRuleName('');
    setRuleTargetDbId(selectedProfile?.id || db.auditDatabases[0]?.id || '');
    setRuleKinds([...ALL_KINDS]);
    setRuleMode('copy');
    setRuleScope('all');
    setRuleBranchId('');
    setRuleMinAmount('');
    setRuleAutoOnCreate(true);
    setRuleOpen(true);
  };

  const openEditRuleModal = (rule: AuditSyncRule) => {
    setEditingRuleId(rule.id);
    setRuleName(rule.name);
    setRuleTargetDbId(rule.targetDbId);
    setRuleKinds(rule.docKinds.length ? [...rule.docKinds] : [...ALL_KINDS]);
    setRuleMode(rule.mode);
    setRuleScope(rule.scope);
    setRuleBranchId(rule.branchId || '');
    setRuleMinAmount(rule.minAmount ? String(rule.minAmount) : '');
    setRuleAutoOnCreate(rule.autoOnCreate);
    setRuleOpen(true);
  };

  const handleSaveRule = () => {
    if (!ruleName.trim() || !ruleTargetDbId || ruleKinds.length === 0) {
      notify('عنوان قانون، دیتابیس مقصد و حداقل یک نوع سند الزامی است.', 'warning');
      return;
    }
    upsertAuditSyncRule({
      id: editingRuleId,
      name: ruleName.trim(),
      active: true,
      targetDbId: ruleTargetDbId,
      docKinds: ruleKinds,
      mode: ruleMode,
      scope: ruleScope,
      branchId: ruleBranchId || undefined,
      minAmount: Number(ruleMinAmount) > 0 ? Number(ruleMinAmount) : undefined,
      autoOnCreate: ruleAutoOnCreate,
    });
    setRuleOpen(false);
    setRefreshTick((n) => n + 1);
  };

  const handleRunRule = (ruleId?: string) => {
    runAuditSyncRules(ruleId, false);
    setRefreshTick((n) => n + 1);
  };

  const handleTransfer = () => {
    if (!selectedProfile) {
      notify('ابتدا یک بانک حسابرسی انتخاب کنید.', 'warning');
      return;
    }
    if (selectedIds.length === 0) {
      notify('حداقل یک سند برای انتقال انتخاب کنید.', 'warning');
      return;
    }
    const ok = transferDocumentsToAuditDb({
      targetDbId: selectedProfile.id,
      kind: transferKind,
      ids: selectedIds,
      mode: transferMode,
      note: transferNote.trim() || undefined,
    });
    if (ok) {
      setSelectedIds([]);
      setTransferNote('');
      setRefreshTick((n) => n + 1);
    }
  };

  const handlePullAllForKind = () => {
    if (!selectedProfile) return;
    pullDocumentsFromAuditDb({
      sourceDbId: selectedProfile.id,
      kind: transferKind,
      mode: pullMode,
      unhideInPrimary: true,
    });
    setRefreshTick((n) => n + 1);
  };

  const handleExportSql = () => {
    if (!selectedPayload) return;
    const sql = generateAuditSqlExport(selectedPayload);
    const blob = new Blob([sql], { type: 'application/sql;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-db-${selectedPayload.profile.code}.sql`;
    a.click();
    URL.revokeObjectURL(url);
    notify('فایل خروجی SQL بانک حسابرسی دانلود شد.');
  };

  const toggleRuleKind = (k: WorkbenchDocKind) => {
    setRuleKinds((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            انتقال سیستمی و خودکار بین بانک‌های اطلاعاتی
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            قوانین همگام‌سازی خودکار، انتقال دوطرفه بین دیتابیس اصلی و حسابرسی، و خروجی SQL ایزوله
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleRunRule()}
            className="h-10 px-4 text-xs font-bold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            همگام‌سازی فوری همه قوانین
          </button>
          <button
            onClick={() => setCreateOpen(true)}
            className="h-10 px-4 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            ایجاد بانک اطلاعاتی دوم
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">بانک‌های اطلاعاتی متصل</div>
          <div className="text-xl font-bold text-slate-900 tabular-nums mt-1.5">
            {formatNumber(db.auditDatabases.length)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">متصل به دیتابیس اصلی</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">قوانین سیستمی فعال</div>
          <div className="text-xl font-bold text-teal-800 tabular-nums mt-1.5">
            {formatNumber(activeRulesCount)} <span className="text-xs font-normal text-slate-500">از {formatNumber(db.auditSyncRules.length)}</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">اجرای خودکار هنگام ثبت سند</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">اسناد در دیتابیس منتخب</div>
          <div className="text-xl font-bold text-slate-900 tabular-nums mt-1.5">
            {formatNumber(totalTransferredInSelected)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 truncate">{selectedProfile?.code || '—'}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">انتقال‌های خودکار ثبت‌شده</div>
          <div className="text-xl font-bold text-emerald-700 tabular-nums mt-1.5">
            {formatNumber(autoTransfersCount)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">بدون دخالت دستی کاربر</div>
        </div>
      </div>

      {/* Connected Audit DB Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {db.auditDatabases.map((profile) => {
          const payload = loadAuditPayload(profile);
          const count =
            payload.journalEntries.length +
            payload.orders.length +
            payload.treasuryVouchers.length +
            payload.warehouseDocs.length +
            payload.purchaseOrders.length +
            payload.taxInvoices.length;
          const linkedRules = db.auditSyncRules.filter((r) => r.targetDbId === profile.id && r.active).length;
          const isActive = selectedProfile?.id === profile.id;
          return (
            <div
              key={profile.id}
              onClick={() => setSelectedDbId(profile.id)}
              className={`bg-white border rounded-xl p-4 cursor-pointer transition-colors ${
                isActive ? 'border-teal-600 ring-1 ring-teal-600/20' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Database className={`w-4 h-4 ${isActive ? 'text-teal-700' : 'text-slate-400'}`} />
                  <div>
                    <div className="text-sm font-bold text-slate-900">{profile.name}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {profile.code} · سال مالی {profile.fiscalYear}
                    </div>
                  </div>
                </div>
                {db.auditDatabases.length > 1 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteAuditDatabase(profile.id);
                    }}
                    className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                    title="حذف بانک حسابرسی"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  {formatNumber(linkedRules)} قانون خودکار متصل
                </span>
                <span className="font-bold text-slate-900 tabular-nums">{formatNumber(count)} سند</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {([
            ['rules', 'قوانین انتقال سیستمی'],
            ['transfer', 'انتقال و بازیابی بین بانک‌ها'],
            ['history', 'محتوای دیتابیس و تاریخچه'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                tab === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'rules' && (
          <button
            onClick={openNewRuleModal}
            className="h-9 px-3.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            تعریف قانون انتقال سیستمی جدید
          </button>
        )}
      </div>

      {/* TAB 1: Systemic Auto-Sync Rules */}
      {tab === 'rules' && (
        <div className="space-y-3">
          {db.auditSyncRules.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
              هنوز قانون انتقال سیستمی تعریف نشده است. برای همگام‌سازی خودکار بین بانک‌ها، یک قانون جدید بسازید.
            </div>
          ) : (
            db.auditSyncRules.map((rule) => {
              const targetDb = db.auditDatabases.find((a) => a.id === rule.targetDbId);
              const branchName = rule.branchId
                ? db.branches.find((b) => b.id === rule.branchId)?.name
                : 'همه شعب';
              return (
                <div
                  key={rule.id}
                  className={`bg-white border rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                    rule.active ? 'border-slate-200' : 'border-slate-200 opacity-70'
                  }`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
                      <span>{rule.name}</span>
                      <span className={`text-[11px] font-semibold ${rule.active ? 'text-emerald-700' : 'text-slate-400'}`}>
                        · {rule.active ? 'فعال' : 'متوقف'}
                      </span>
                      {rule.autoOnCreate && rule.active && (
                        <span className="text-[11px] font-semibold text-teal-700">· اجرای خودکار</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>مقصد: <strong className="text-slate-900">{targetDb?.name || '—'}</strong></span>
                      <span className="text-slate-300">|</span>
                      <span>حالت: <strong>{rule.mode === 'move' ? 'انتقال و مخفی‌سازی از مبدأ' : 'آینه‌سازی (کپی پیوسته)'}</strong></span>
                      <span className="text-slate-300">|</span>
                      <span>دامنه: <strong>{SCOPE_LABELS[rule.scope]}</strong></span>
                      <span className="text-slate-300">|</span>
                      <span>شعبه: <strong>{branchName}</strong></span>
                      {rule.minAmount ? (
                        <>
                          <span className="text-slate-300">|</span>
                          <span className="tabular-nums">حداقل مبلغ: <strong>{formatToman(rule.minAmount)}</strong></span>
                        </>
                      ) : null}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      انواع سند: {rule.docKinds.map((k) => WORKBENCH_KIND_LABELS[k]).join('، ')}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      مجموع منتقل‌شده توسط این قانون: {formatNumber(rule.lastSyncedCount || 0)} سند
                      {rule.lastRunAt ? ` · آخرین اجرا: ${formatDateTime(rule.lastRunAt)}` : ' · هنوز اجرا نشده'}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleRunRule(rule.id)}
                      className="h-9 px-3 text-xs font-bold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      اجرای فوری
                    </button>
                    <button
                      onClick={() => toggleAuditSyncRule(rule.id)}
                      className="h-9 px-2.5 text-xs font-semibold bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      title={rule.active ? 'توقف موقت' : 'فعال‌سازی'}
                    >
                      {rule.active ? (
                        <ToggleRight className="w-4 h-4 text-emerald-700" />
                      ) : (
                        <ToggleLeft className="w-4 h-4 text-slate-400" />
                      )}
                      {rule.active ? 'فعال' : 'غیرفعال'}
                    </button>
                    <button
                      onClick={() => openEditRuleModal(rule)}
                      className="h-9 w-9 inline-flex items-center justify-center bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-700 cursor-pointer"
                      title="ویرایش قانون"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => deleteAuditSyncRule(rule.id)}
                      className="h-9 w-9 inline-flex items-center justify-center bg-white border border-slate-200 hover:bg-red-50 rounded-lg text-red-600 cursor-pointer"
                      title="حذف قانون"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: Bidirectional Push / Pull Transfer */}
      {tab === 'transfer' && selectedProfile && selectedPayload && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <ArrowLeftRight className="w-4 h-4 text-teal-700" />
                ارسال دسته‌ای از دیتابیس اصلی به «{selectedProfile.name}»
              </div>
              <select
                value={transferKind}
                onChange={(e) => {
                  setTransferKind(e.target.value as WorkbenchDocKind);
                  setSelectedIds([]);
                }}
                className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                {ALL_KINDS.map((k) => (
                  <option key={k} value={k}>{WORKBENCH_KIND_LABELS[k]}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={transferMode}
                onChange={(e) => setTransferMode(e.target.value as 'copy' | 'move')}
                className="h-9 px-2.5 border border-slate-200 rounded-lg bg-white font-semibold"
              >
                <option value="copy">کپی در دیتابیس دوم (حفظ در سیستم اصلی)</option>
                <option value="move">انتقال و مخفی‌سازی از سیستم اصلی</option>
              </select>
              <input
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
                placeholder="یادداشت انتقال..."
                className="flex-1 min-w-[160px] h-9 px-3 border border-slate-200 rounded-lg"
              />
              <button
                onClick={handleTransfer}
                disabled={selectedIds.length === 0}
                className="h-9 px-4 font-bold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg cursor-pointer"
              >
                ارسال ({formatNumber(selectedIds.length)})
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-100 sticky top-0 text-slate-500">
                  <tr>
                    <th className="py-2 px-3 w-9">
                      <input
                        type="checkbox"
                        checked={sourceDocs.length > 0 && selectedIds.length === sourceDocs.length}
                        onChange={() =>
                          setSelectedIds(selectedIds.length === sourceDocs.length ? [] : sourceDocs.map((d) => d.id))
                        }
                        className="accent-teal-700"
                      />
                    </th>
                    <th className="py-2 px-3">شماره</th>
                    <th className="py-2 px-3">شرح</th>
                    <th className="py-2 px-3 text-left">مبلغ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sourceDocs.map((doc) => (
                    <tr key={doc.id} className={doc.isHidden ? 'bg-amber-50/40' : 'hover:bg-slate-50'}>
                      <td className="py-2 px-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(doc.id)}
                          onChange={() =>
                            setSelectedIds((p) => (p.includes(doc.id) ? p.filter((x) => x !== doc.id) : [...p, doc.id]))
                          }
                          className="accent-teal-700"
                        />
                      </td>
                      <td className="py-2 px-3 font-mono font-bold whitespace-nowrap">
                        #{doc.number}
                        <div className="text-[10px] font-normal text-slate-400">{doc.date}</div>
                      </td>
                      <td className="py-2 px-3">
                        {doc.label}
                        {doc.isHidden && <span className="text-amber-700 font-bold mr-1.5 text-[10px]">· مخفی</span>}
                      </td>
                      <td className="py-2 px-3 text-left font-semibold tabular-nums whitespace-nowrap">
                        {formatToman(doc.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Reverse Pull / Restore Panel */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ArrowDownToLine className="w-4 h-4 text-teal-700" />
                بازیابی معکوس به بانک اصلی
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                اسناد موجود در «{selectedProfile.name}» از نوع <strong>{WORKBENCH_KIND_LABELS[transferKind]}</strong> را به دیتابیس اصلی بازمی‌گرداند و نمایش آن‌ها را فعال می‌کند.
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs flex items-center justify-between">
              <span className="text-slate-600">رکورد قابل بازیابی</span>
              <span className="font-extrabold font-mono text-slate-900 tabular-nums">
                {formatNumber(secondaryCountForKind)} سند
              </span>
            </div>

            <div className="space-y-1.5 text-xs">
              <label className="block text-[11px] text-slate-500">حالت بازیابی</label>
              <select
                value={pullMode}
                onChange={(e) => setPullMode(e.target.value as 'copy' | 'move')}
                className="w-full h-9 px-2.5 border border-slate-200 rounded-lg bg-white"
              >
                <option value="copy">بازگردانی به اصلی (با حفظ نسخه در حسابرسی)</option>
                <option value="move">انتقال کامل به اصلی و حذف از حسابرسی</option>
              </select>
            </div>

            <button
              onClick={handlePullAllForKind}
              disabled={secondaryCountForKind === 0}
              className="w-full h-10 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowDownToLine className="w-4 h-4" />
              بازیابی سیستمی ({formatNumber(secondaryCountForKind)})
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: DB Content Inspector & Full Transfer Log */}
      {tab === 'history' && selectedProfile && selectedPayload && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <div className="text-sm font-bold text-slate-900">
                  محتوای بانک حسابرسی متصل — {selectedProfile.name}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  جمع کل: {formatNumber(totalTransferredInSelected)} رکورد · آخرین همگام‌سازی: {formatDateTime(selectedPayload.updatedAt)}
                </div>
              </div>
              <button
                onClick={handleExportSql}
                className="h-9 px-3.5 text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                خروجی SQL
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {[
                ['اسناد حسابداری دوطرفه', selectedPayload.journalEntries.length],
                ['فاکتورهای فروش', selectedPayload.orders.length],
                ['قبوض دریافت و پرداخت خزانه', selectedPayload.treasuryVouchers.length],
                ['اسناد انبار (رسید و حواله)', selectedPayload.warehouseDocs.length],
                ['فاکتورهای خرید', selectedPayload.purchaseOrders.length],
                ['صورتحساب‌های مالیاتی', selectedPayload.taxInvoices.length],
              ].map(([label, count]) => (
                <div key={String(label)} className="flex items-center justify-between py-2.5 px-3.5 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-slate-700">{label}</span>
                  <span className="font-bold font-mono text-slate-900 tabular-nums">{formatNumber(Number(count))}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 text-xs font-bold text-slate-900">
              تاریخچه کامل انتقال‌های سیستمی و دستی ({formatNumber(db.auditTransfers.length)})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-100 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4">زمان</th>
                    <th className="py-2.5 px-4">روش انتقال</th>
                    <th className="py-2.5 px-4">دیتابیس</th>
                    <th className="py-2.5 px-4">نوع سند</th>
                    <th className="py-2.5 px-4 text-center">تعداد</th>
                    <th className="py-2.5 px-4">عملیات</th>
                    <th className="py-2.5 px-4 text-left">جمع مبلغ</th>
                    <th className="py-2.5 px-4">مجری</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {db.auditTransfers.map((tr) => (
                    <tr key={tr.id}>
                      <td className="py-2.5 px-4 text-slate-500 tabular-nums whitespace-nowrap">{formatDateTime(tr.transferredAt)}</td>
                      <td className="py-2.5 px-4 whitespace-nowrap font-semibold">
                        {tr.direction === 'pull' ? (
                          <span className="text-indigo-700">بازیابی معکوس</span>
                        ) : tr.isAutomatic ? (
                          <span className="text-emerald-700">سیستمی · خودکار</span>
                        ) : (
                          <span className="text-slate-600">دستی</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{tr.targetDbName}</td>
                      <td className="py-2.5 px-4 whitespace-nowrap">{WORKBENCH_KIND_LABELS[tr.docKind]}</td>
                      <td className="py-2.5 px-4 text-center font-bold tabular-nums">{formatNumber(tr.docCount)}</td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {tr.direction === 'pull'
                          ? tr.mode === 'move' ? 'انتقال به اصلی' : 'بازگردانی'
                          : tr.mode === 'move' ? 'انتقال + مخفی' : 'آینه‌سازی (کپی)'}
                      </td>
                      <td className="py-2.5 px-4 text-left font-bold tabular-nums whitespace-nowrap">{formatToman(tr.totalAmount)}</td>
                      <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{tr.actorName}</td>
                    </tr>
                  ))}
                  {db.auditTransfers.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">هنوز انتقالی ثبت نشده است.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Create Audit DB Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-5 space-y-3 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">ایجاد بانک اطلاعاتی دوم حسابرسی</h3>
              <button onClick={() => setCreateOpen(false)} className="text-slate-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="نام بانک اطلاعاتی (مثلاً حسابرسی ویژه ۱۴۰۵)" className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
            <div className="grid grid-cols-2 gap-3">
              <input dir="ltr" value={newCode} onChange={(e) => setNewCode(e.target.value)} placeholder="کد یکتا (AUD-1405-B)" className="h-10 px-3 font-mono text-right border border-slate-200 rounded-lg" />
              <input value={newFiscalYear} onChange={(e) => setNewFiscalYear(e.target.value)} placeholder="سال مالی" className="h-10 px-3 border border-slate-200 rounded-lg" />
            </div>
            <select value={newBranchId} onChange={(e) => setNewBranchId(e.target.value)} className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white">
              <option value="">همه شعب</option>
              {db.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="توضیحات..." className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
            <div className="flex gap-2 pt-1">
              <button onClick={handleCreateDb} className="flex-1 h-10 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer">
                ایجاد و اتصال دیتابیس
              </button>
              <button onClick={() => setCreateOpen(false)} className="h-10 px-4 font-semibold bg-slate-100 rounded-lg cursor-pointer">انصراف</button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Systemic Sync Rule Modal */}
      {ruleOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-lg p-5 space-y-3.5 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingRuleId ? 'ویرایش قانون انتقال سیستمی' : 'تعریف قانون انتقال سیستمی'}
              </h3>
              <button onClick={() => setRuleOpen(false)} className="text-slate-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">نام قانون</label>
              <input value={ruleName} onChange={(e) => setRuleName(e.target.value)} placeholder="مثلاً انتقال خودکار اسناد مخفی به آرشیو" className="w-full h-10 px-3 border border-slate-200 rounded-lg" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">بانک اطلاعاتی مقصد</label>
                <select value={ruleTargetDbId} onChange={(e) => setRuleTargetDbId(e.target.value)} className="w-full h-10 px-2.5 border border-slate-200 rounded-lg bg-white">
                  {db.auditDatabases.map((a) => (
                    <option key={a.id} value={a.id}>{a.name} ({a.code})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">حالت انتقال</label>
                <select value={ruleMode} onChange={(e) => setRuleMode(e.target.value as 'copy' | 'move')} className="w-full h-10 px-2.5 border border-slate-200 rounded-lg bg-white">
                  <option value="copy">کپی پیوسته (حفظ در بانک اصلی)</option>
                  <option value="move">انتقال و مخفی‌سازی از بانک اصلی</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">دامنه اسناد</label>
                <select value={ruleScope} onChange={(e) => setRuleScope(e.target.value as AuditSyncScope)} className="w-full h-10 px-2.5 border border-slate-200 rounded-lg bg-white">
                  {(Object.keys(SCOPE_LABELS) as AuditSyncScope[]).map((sc) => (
                    <option key={sc} value={sc}>{SCOPE_LABELS[sc]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">فیلتر شعبه</label>
                <select value={ruleBranchId} onChange={(e) => setRuleBranchId(e.target.value)} className="w-full h-10 px-2.5 border border-slate-200 rounded-lg bg-white">
                  <option value="">همه شعب</option>
                  {db.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">حداقل مبلغ (تومان، اختیاری)</label>
              <input type="number" min={0} value={ruleMinAmount} onChange={(e) => setRuleMinAmount(e.target.value)} placeholder="مثلاً ۵۰۰۰۰۰" className="w-full h-10 px-3 border border-slate-200 rounded-lg tabular-nums" />
            </div>
            <div>
              <div className="text-[11px] text-slate-500 mb-1.5">انواع اسناد مشمول قانون</div>
              <div className="grid grid-cols-2 gap-2">
                {ALL_KINDS.map((k) => (
                  <label key={k} className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ruleKinds.includes(k)}
                      onChange={() => toggleRuleKind(k)}
                      className="accent-teal-700"
                    />
                    {WORKBENCH_KIND_LABELS[k]}
                  </label>
                ))}
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-slate-800 font-semibold pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={ruleAutoOnCreate}
                onChange={(e) => setRuleAutoOnCreate(e.target.checked)}
                className="accent-teal-700 w-4 h-4"
              />
              اجرای خودکار بلافاصله پس از ثبت یا تغییر اسناد
            </label>
            <div className="flex gap-2 pt-1">
              <button onClick={handleSaveRule} className="flex-1 h-10 font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer">
                ذخیره قانون سیستمی
              </button>
              <button onClick={() => setRuleOpen(false)} className="h-10 px-4 font-semibold bg-slate-100 rounded-lg cursor-pointer">انصراف</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
