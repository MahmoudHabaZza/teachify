<?php

namespace App\Http\Controllers\Api\Platform;

use App\Http\Controllers\Controller;
use App\Models\Tenant;
use App\Services\Billing\BunnyPrepaidWalletService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Throwable;

class BunnyPrepaidController extends Controller
{
    public function __construct(private readonly BunnyPrepaidWalletService $service) {}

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
