<?php

namespace App\Policies;

use App\Models\Tenant;
use App\Models\TenantUser;
use App\Services\Authorization\TenantAuthorizationService;

class AuditPolicy
{
    public function __construct(private readonly TenantAuthorizationService $authorization)
    {
    }

    public function viewAuditLogs(TenantUser $viewer, Tenant $tenant): bool
    {
        if ($viewer->tenant_id !== $tenant->id || $viewer->status !== 'active') {
            return false;
        }

        return $this->isTenantOperator($viewer, $tenant)
            || $this->authorization->hasPermission($viewer->user, $tenant, 'audit-log.view');
    }

    public function viewActivityLogs(TenantUser $viewer, Tenant $tenant): bool
    {
        if ($viewer->tenant_id !== $tenant->id || $viewer->status !== 'active') {
            return false;
        }

        return $this->authorization->hasRole($viewer->user, $tenant, 'student')
            || $this->isTenantOperator($viewer, $tenant)
            || $this->authorization->hasPermission($viewer->user, $tenant, 'activity-log.view');
    }

    public function viewOwnActivity(TenantUser $viewer, Tenant $tenant): bool
    {
        return $viewer->tenant_id === $tenant->id && $viewer->status === 'active';
    }

    private function isTenantOperator(TenantUser $viewer, Tenant $tenant): bool
    {
        return $this->authorization->hasRole($viewer->user, $tenant, 'tenant_owner')
            || $this->authorization->hasRole($viewer->user, $tenant, 'admin');
    }
}
