import type { UserPermissions, UserRole } from '../types/restaurant';

export const DEFAULT_PERMS_BY_ROLE: Record<UserRole, UserPermissions> = {
  admin: {
    canViewReports: true,
    canEditMenu: true,
    canManageInventory: true,
    canAccessAccounting: true,
    canManageFestivals: true,
    canApproveVoid: true,
    canManageUsers: true,
  },
  manager: {
    canViewReports: true,
    canEditMenu: true,
    canManageInventory: true,
    canAccessAccounting: true,
    canManageFestivals: true,
    canApproveVoid: true,
    canManageUsers: false,
  },
  accountant: {
    canViewReports: true,
    canEditMenu: false,
    canManageInventory: false,
    canAccessAccounting: true,
    canManageFestivals: false,
    canApproveVoid: false,
    canManageUsers: false,
  },
  warehouse: {
    canViewReports: false,
    canEditMenu: false,
    canManageInventory: true,
    canAccessAccounting: false,
    canManageFestivals: false,
    canApproveVoid: false,
    canManageUsers: false,
  },
  cashier: {
    canViewReports: false,
    canEditMenu: false,
    canManageInventory: false,
    canAccessAccounting: false,
    canManageFestivals: false,
    canApproveVoid: false,
    canManageUsers: false,
  },
  waiter: {
    canViewReports: false,
    canEditMenu: false,
    canManageInventory: false,
    canAccessAccounting: false,
    canManageFestivals: false,
    canApproveVoid: false,
    canManageUsers: false,
  },
};

export const PERMISSION_LABELS: { key: keyof UserPermissions; label: string }[] = [
  { key: 'canViewReports', label: 'مشاهده گزارش‌ها و سود و زیان' },
  { key: 'canEditMenu', label: 'ویرایش منو، غذا و دسته‌بندی' },
  { key: 'canManageInventory', label: 'مدیریت انبار، کالا و انبارگردانی' },
  { key: 'canAccessAccounting', label: 'دسترسی به حسابداری و دریافت/پرداخت' },
  { key: 'canManageFestivals', label: 'ایجاد و مدیریت جشنواره‌ها' },
  { key: 'canApproveVoid', label: 'تأیید ابطال و حذف فاکتور (مدیریت)' },
  { key: 'canManageUsers', label: 'مدیریت کاربران و تعیین دسترسی‌ها' },
];

export const ELEVATED_ROLES: UserRole[] = ['admin', 'manager', 'accountant'];
export const SELF_REGISTER_ROLES: UserRole[] = ['cashier', 'waiter', 'warehouse'];
