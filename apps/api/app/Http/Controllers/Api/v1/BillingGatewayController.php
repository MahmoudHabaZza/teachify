<?php

namespace App\Http\Controllers\Api\v1;

use App\Http\Controllers\Controller;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Billing\BillingGatewayService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class BillingGatewayController extends Controller
{
    public function checkout(Request $request, BillingGatewayService $gateway): JsonResponse
    {
        $tenant = currentTenant();
        abort_unless($this->isTenantAdmin($request->user(), $tenant), 403);
        $data = $request->validate(['amount' => ['required', 'string', 'regex:/^(?=.*[1-9])\d{1,16}(?:\.\d{1,2})?$/'], 'currency' => ['required', 'string', 'size:3'], 'package_id' => ['nullable', 'integer', 'exists:billing_topup_packages,id']]);
        $name = preg_split('/\s+/', trim((string) $request->user()->name), 2) ?: [];
        $payment = $gateway->create($tenant, $data['amount'], strtoupper($data['currency']), [
            'first_name' => $name[0] ?? 'Tenant', 'last_name' => $name[1] ?? 'Admin', 'email' => $request->user()->email,
            'phone' => $tenant->phone ?: '', 'country' => 'EG',
        ], rtrim(config('app.url'), '/'), isset($data['package_id']) ? (int) $data['package_id'] : null);
        return response()->json(['reference' => $payment->reference, 'checkout_url' => $payment->checkout_url, 'base_amount' => $payment->base_amount, 'fee_amount' => $payment->fee_amount, 'charged_amount' => $payment->charged_amount, 'currency' => $payment->currency], 201);
    }

    public function webhook(Request $request, BillingGatewayService $gateway): JsonResponse
    {
        $payload = $request->input('obj');
        if (! is_array($payload)) $payload = $request->all();
        $signature = (string) ($request->query('hmac') ?? $request->input('hmac', ''));
        $result = $gateway->webhook($payload, $signature);
        return response()->json($result, $result['accepted'] ? 200 : 401);
    }

    private function isTenantAdmin(User $user, Tenant $tenant): bool
    {
        $membership = $user->memberships()->where('tenant_id', $tenant->id)->first();
        return (bool) ($membership && $membership->roles()->whereIn('slug', ['tenant_owner','admin','tenant_admin'])->exists());
    }
}
