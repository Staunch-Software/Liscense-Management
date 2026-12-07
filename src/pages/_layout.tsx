import { Bell, Boxes, ChartNoAxesCombined, FileClock, KeyRound, LayoutDashboard, Mail, PackageOpen, RefreshCw, Settings, UsersRound } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';

const navigation = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/licenses', label: 'Licenses', icon: KeyRound },
  { to: '/customers', label: 'Customers', icon: UsersRound },
  { to: '/products', label: 'Products', icon: Boxes },
  { to: '/renewals', label: 'Renewals', icon: RefreshCw },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/email-notifications', label: 'Email Notifications', icon: Mail },
  { to: '/audit-logs', label: 'Audit Logs', icon: FileClock },
  { to: '/reports', label: 'Reports', icon: ChartNoAxesCombined },

];

export default function Layout() {
  const location = useLocation();
  const pageTitle = [...navigation, { to: '/settings', label: 'Settings', icon: Settings }].find((item: { to: string }) => item.to === location.pathname)?.label;
  return (
    <SidebarProvider className="app-shell">
      <div className="flex min-h-screen w-full min-w-0 bg-background text-foreground">
        <Sidebar collapsible="icon">
          <SidebarHeader className="border-b p-3 lg:p-5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="shrink-0 rounded-md bg-sidebar-primary p-2 text-sidebar-primary-foreground"><PackageOpen className="size-5" /></div>
              <div className="min-w-0 group-data-[collapsible=icon]:hidden"><p className="truncate font-semibold">License Control</p><p className="truncate text-xs text-sidebar-foreground">Purchase Team</p></div>
            </div>
          </SidebarHeader>
          <SidebarContent><SidebarGroup><SidebarGroupContent><SidebarMenu>
            {navigation.map(({ to, label, icon: Icon }) => (
              <SidebarMenuItem key={to}><SidebarMenuButton asChild isActive={location.pathname === to}><NavLink to={to} end={to === '/'}><Icon /><span>{label}</span></NavLink></SidebarMenuButton></SidebarMenuItem>
            ))}
          </SidebarMenu></SidebarGroupContent></SidebarGroup></SidebarContent>
          <SidebarFooter>
            <SidebarMenu>
              <SidebarMenuItem><SidebarMenuButton asChild isActive={location.pathname === '/settings'}><NavLink to="/settings"><Settings /><span>Settings</span></NavLink></SidebarMenuButton></SidebarMenuItem>
            </SidebarMenu>
          </SidebarFooter>
        </Sidebar>
        <div className="min-w-0 max-w-full flex-1">
          <header className="flex h-14 items-center border-b bg-card px-[var(--shell-gutter)] text-card-foreground"><SidebarTrigger />{pageTitle && <span className="ml-2 truncate text-base font-bold text-foreground">{pageTitle}</span>}<div className="ml-auto flex min-w-0 items-center gap-2 text-xs text-muted-foreground"><span className="size-2 shrink-0 rounded-full bg-primary" /><span className="truncate">Dataverse-ready</span></div></header>
          <main className="mx-auto w-full max-w-[1500px] min-w-0 px-[var(--shell-gutter)] py-[clamp(1rem,2.4vw,2rem)]"><Outlet /></main>
        </div>
      </div>
    </SidebarProvider>
  );
}
