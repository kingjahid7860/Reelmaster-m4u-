import AdminShell from '@/components/admin/AdminShell';

export const metadata = {
  title: 'Admin — Reelmaster m4u',
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }) {
  return <AdminShell>{children}</AdminShell>;
}
