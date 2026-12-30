<?php

namespace App\Http\Controllers\Api\Platform;

use App\Http\Controllers\Controller;
use App\Models\Tenant;
use App\Services\Billing\BillingVoucherService;
use App\Services\Billing\BunnyPrepaidWalletService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Throwable;

class BunnyPrepaidController extends Controller
{
    public function __construct(
        private readonly BunnyPrepaidWalletService $service,
        private readonly BillingVoucherService $vouchers,
    ) {}

    public function index(): JsonResponse
    {
        try {
            return response()->json($this->service->snapshot());
        } catch (Throwable $exception) {
            return response()->json(['message' => $exception->getMessage()], $exception->getCode() === 502 ? 502 : 500);
        }
    }

    public function allocate(Request $request, Tenant $tenant): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'string', 'max:20'],
            'reference' => ['nullable', 'string', 'max:100'],
            'note' => ['nullable', 'string', 'max:500'],
            'idempotency_key' => ['required', 'string', 'max:100'],
        ]);
        try {
            $result = $this->service->allocate(
                $tenant,
                $request->user(),
                $data['amount'],
                $data['reference'] ?? null,
                $data['note'] ?? null,
                $data['idempotency_key'],
            );
        } catch (ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            return response()->json(['message' => 'Bunny prepaid allocation failed: '.$exception->getMessage()], 502);
        }

        return response()->json([
            'already_applied' => $result['already_applied'],
            'transaction' => [
                'id' => $result['transaction']->id,
                'amount' => $result['transaction']->amount,
                'balance_after' => $result['transaction']->balance_after,
                'currency' => $result['transaction']->currency,
                'reference' => $result['transaction']->reference,
            ],
            'snapshot' => $result['snapshot'],
        ], $result['already_applied'] ? 200 : 201);
    }

    /** USD voucher batches used to recharge tenant Bunny balances. */
    public function vouchers(): JsonResponse
    {
        $batches = DB::table('billing_voucher_batches')
            ->where('currency', 'USD')
            ->latest('id')
            ->limit(100)
            ->get()
            ->map(function ($batch): array {
                $vouchers = DB::table('billing_vouchers')->where('batch_id', $batch->id);
                $tenant = $batch->restricted_tenant_id
                    ? DB::table('tenants')->where('id', $batch->restricted_tenant_id)->first(['id', 'name'])
                    : null;
                return [
                    'id' => $batch->id,
                    'label' => $batch->label,
                    'quantity' => $batch->quantity,
                    'value_usd' => (string) $batch->value,
                    'total_usd' => number_format((float) $batch->value * (int) $batch->quantity, 2, '.', ''),
                    'currency' => $batch->currency,
                    'expires_at' => $batch->expires_at,
                    'revoked_at' => $batch->revoked_at,
                    'restricted_tenant_id' => $batch->restricted_tenant_id,
                    'restricted_tenant_name' => $tenant?->name,
                    'redeemed_count' => (clone $vouchers)->whereNotNull('redeemed_at')->count(),
                    'created_at' => $batch->created_at ? \Illuminate\Support\Carbon::parse($batch->created_at)->toIso8601String() : null,
                ];
            });

        return response()->json(['batches' => $batches]);
    }

    /** Generate one-time USD recharge codes backed by the live Bunny balance. */
    public function generateVouchers(Request $request): JsonResponse
    {
        $data = $request->validate([
            'label' => ['required', 'string', 'max:120'],
            'quantity' => ['required', 'integer', 'min:1', 'max:500'],
            'value' => ['required', 'string', 'regex:/^(?=.*[1-9])\d{1,16}(?:\.\d{1,2})?$/'],
            'expires_at' => ['nullable', 'date', 'after:now'],
            'tenant_id' => ['nullable', 'integer', 'exists:tenants,id'],
        ]);

        $total = (float) $data['value'] * (int) $data['quantity'];
        $available = (float) $this->service->availableToAllocateUsd();
        if ($total > $available + 0.001) {
            return response()->json([
                'message' => 'The total value of the codes exceeds the live available Bunny balance ('.$available.' USD). Recharge Bunny or generate fewer/smaller codes.',
                'available_usd' => number_format($available, 2, '.', ''),
            ], 422);
        }

        $result = $this->vouchers->generateBatch([
            'label' => $data['label'],
            'quantity' => $data['quantity'],
            'value' => $data['value'],
            'currency' => 'USD',
            'expires_at' => $data['expires_at'] ?? null,
            'restricted_tenant_id' => $data['tenant_id'] ?? null,
            'codes' => array_fill(0, (int) $data['quantity'], true),
        ], $request->user());

        return response()->json([
            'message' => 'Recharge codes generated.',
            'batch_id' => $result['batch_id'],
            'codes' => $result['codes'],
            'value_usd' => $data['value'],
            'currency' => 'USD',
        ], 201);
    }

    public function syncCharges(Request $request): JsonResponse
    {
        try {
            $result = $this->service->syncMonthCharges($request->user());
        } catch (Throwable $exception) {
            return response()->json(['message' => 'Bunny charge sync failed: '.$exception->getMessage()], 502);
        }
        return response()->json($result);
    }
}
