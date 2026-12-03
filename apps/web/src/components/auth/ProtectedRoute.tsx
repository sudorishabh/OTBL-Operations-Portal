"use client";
import React, { ReactNode, useEffect } from "react";
import { useRouter } from "next/navigation";
import RouteSkeleton from "@/components/skeleton/route-skeleton";
import type { Permissions } from "@pkg/auth/permissions";
import { useAuthContext, useCan, useHasAnyRole } from "@/contexts/AuthContext";

type ProtectedRouteProps = {
  children: ReactNode;
  redirectTo?: string;
  loadingComponent?: ReactNode;
  forbiddenComponent?: ReactNode;
};

export const ProtectedRoute = ({
  children,
  redirectTo = "/login",
  loadingComponent = <DefaultLoading />,
}: ProtectedRouteProps) => {
  const router = useRouter();
  const { isAuthenticated, isUserLoading } = useAuthContext();

  useEffect(() => {
    if (isUserLoading || isAuthenticated) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      router.push(redirectTo);
    });
    return () => {
      cancelled = true;
    };
  }, [isUserLoading, isAuthenticated, redirectTo, router]);

  if (isUserLoading) {
    return <>{loadingComponent}</>;
  }

  if (!isAuthenticated) {
    return null;
  }

  return <>{children}</>;
};

type PermissionRouteProps = ProtectedRouteProps & {
  permissions: Permissions;
};

// Shows the page to a signed-in user whose role grants `permissions`.
export const PermissionRoute = ({
  children,
  permissions,
  redirectTo = "/login",
  loadingComponent = <DefaultLoading />,
  forbiddenComponent = <DefaultForbidden />,
}: PermissionRouteProps) => {
  const router = useRouter();
  const { isAuthenticated, isUserLoading } = useAuthContext();
  const hasRequiredRole = useCan(permissions);

  useEffect(() => {
    if (isUserLoading || isAuthenticated) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      router.push(redirectTo);
    });
    return () => {
      cancelled = true;
    };
  }, [isUserLoading, isAuthenticated, redirectTo, router]);

  if (isUserLoading) {
    return <>{loadingComponent}</>;
  }

  if (!isAuthenticated) {
    return null;
  }

  if (!hasRequiredRole) {
    return <>{forbiddenComponent}</>;
  }

  return <>{children}</>;
};

type MultiRoleProtectedRouteProps = ProtectedRouteProps & {
  allowedRoles: string[];
};

export const MultiRoleProtectedRoute = ({
  children,
  allowedRoles,
  redirectTo = "/login",
  loadingComponent = <DefaultLoading />,
  forbiddenComponent = <DefaultForbidden />,
}: MultiRoleProtectedRouteProps) => {
  const router = useRouter();
  const { isAuthenticated, isUserLoading } = useAuthContext();
  const hasAllowedRole = useHasAnyRole(allowedRoles);

  useEffect(() => {
    if (isUserLoading || isAuthenticated) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      router.push(redirectTo);
    });
    return () => {
      cancelled = true;
    };
  }, [isUserLoading, isAuthenticated, redirectTo, router]);

  if (isUserLoading) {
    return <>{loadingComponent}</>;
  }

  if (!isAuthenticated) {
    return null;
  }

  if (!hasAllowedRole) {
    return <>{forbiddenComponent}</>;
  }

  return <>{children}</>;
};

// Pages for setting the portal up, such as managing users.
export const AdminRoute = ({
  children,
  ...props
}: Omit<PermissionRouteProps, "permissions">) => (
  <PermissionRoute
    permissions={{ portal: ["administer"] }}
    {...props}>
    {children}
  </PermissionRoute>
);

// The developer tools: bulk edits and deletes, resets and the database.
export const DeveloperRoute = ({
  children,
  ...props
}: Omit<PermissionRouteProps, "permissions">) => (
  <PermissionRoute
    permissions={{ developer: ["access"] }}
    {...props}>
    {children}
  </PermissionRoute>
);

// The page's backdrop and shape rather than a spinner on a blank screen.
const DefaultLoading = () => <RouteSkeleton />;

const DefaultForbidden = () => (
  <div className='flex flex-col items-center justify-center min-h-screen gap-4'>
    <h1 className='text-2xl font-bold text-red-600'>Access Denied</h1>
    <p className='text-gray-600'>
      You don&apos;t have permission to access this page.
    </p>
  </div>
);
