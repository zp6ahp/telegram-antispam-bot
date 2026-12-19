import AdminApp from '@/components/AdminApp';

export const metadata = {
  title: 'Панель управления — AntiSpam Bot',
};

export const dynamic = 'force-dynamic';

export default function AdminPage() {
  return <AdminApp />;
}
