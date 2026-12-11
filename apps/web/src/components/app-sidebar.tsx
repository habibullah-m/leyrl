import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@leyrl/ui/components/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarRail,
} from "@leyrl/ui/components/sidebar";
import {
  Link,
  type LinkProps,
  Navigate,
  useMatchRoute,
  useNavigate,
} from "@tanstack/react-router";
import {
  ChevronsUpDown,
  LayoutDashboard,
  LogOut,
  type LucideIcon,
  Package,
  Plus,
  Receipt,
} from "lucide-react";

import { authClient } from "@/lib/auth-client";

type NavItem = {
  title: string;
  to: LinkProps["to"];
  icon: LucideIcon;
  /** Only active on this exact path (used for Overview). */
  exact?: boolean;
  /** Quick-create link shown on hover next to the item. */
  create?: { to: LinkProps["to"]; label: string };
};

const overview: NavItem = {
  title: "Overview",
  to: "/dashboard",
  icon: LayoutDashboard,
  exact: true,
};

const storeNav: NavItem[] = [
  {
    title: "Products",
    to: "/dashboard/products",
    icon: Package,
    create: { to: "/dashboard/products/new", label: "New product" },
  },
  { title: "Orders", to: "/dashboard/orders", icon: Receipt },
  // Add only if a product needs more than one video:
  // { title: "Videos", to: "/dashboard/videos", icon: Clapperboard, create: { to: "/dashboard/videos/new", label: "Upload video" } },
];

function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function AppSidebar() {
  const navigate = useNavigate();
  const matchRoute = useMatchRoute();
  const { data: session, isPending } = authClient.useSession();

  // `throw redirect()` only works in beforeLoad/loader; in a component, render <Navigate />.
  if (!isPending && !session) {
    return <Navigate to="/login" />;
  }

  const isActive = (item: NavItem) =>
    Boolean(matchRoute({ to: item.to, fuzzy: !item.exact }));

  const signOut = () =>
    authClient.signOut({
      fetchOptions: { onSuccess: () => navigate({ to: "/" }) },
    });

  const renderItem = (item: NavItem) => (
    <SidebarMenuItem key={item.title}>
      <SidebarMenuButton
        render={<Link to={item.to} />}
        isActive={isActive(item)}
        tooltip={item.title}
      >
        <item.icon />
        <span>{item.title}</span>
      </SidebarMenuButton>
      {item.create && (
        <SidebarMenuAction render={<Link to={item.create.to} />} showOnHover>
          <Plus />
          <span className="sr-only">{item.create.label}</span>
        </SidebarMenuAction>
      )}
    </SidebarMenuItem>
  );

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link to="/dashboard" />}>
              {/* Swap for the leyrl logo */}
              <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary font-semibold text-primary-foreground">
                L
              </div>
              <div className="grid flex-1 text-left leading-tight">
                <span className="truncate font-semibold">leyrl</span>
                <span className="truncate text-muted-foreground text-xs">
                  Seller dashboard
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>{renderItem(overview)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Store</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>{storeNav.map((item) => renderItem(item))}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            {isPending || !session ? (
              <SidebarMenuSkeleton showIcon className="h-12" />
            ) : (
              <DropdownMenu>
                <DropdownMenuTrigger render={<SidebarMenuButton size="lg" />}>
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted font-medium text-xs">
                    {initials(session.user.name)}
                  </div>
                  <div className="grid flex-1 text-left leading-tight">
                    <span className="truncate font-medium">{session.user.name}</span>
                    <span className="truncate text-muted-foreground text-xs">
                      {session.user.email}
                    </span>
                  </div>
                  <ChevronsUpDown className="ml-auto size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="start" className="min-w-56 bg-card">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="truncate">{session.user.email}</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={signOut}>
                      <LogOut />
                      Sign out
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
