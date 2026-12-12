<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('billing_method_settings', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->nullable()->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('tenant_scope_id')->default(0);
            $table->string('method', 32);
            $table->boolean('enabled');
            $table->foreignId('updated_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->unique(['tenant_scope_id', 'method']);
        });

        Schema::create('billing_transfer_details', function (Blueprint $table): void {
            $table->id();
            $table->string('method', 32)->unique();
            $table->json('details');
            $table->boolean('enabled')->default(true);
            $table->foreignId('updated_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamps();
        });

        Schema::create('billing_gateway_fee_settings', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->nullable()->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('tenant_scope_id')->default(0);
            $table->boolean('fee_enabled')->default(false);
            $table->decimal('fee_percent', 8, 4)->default(0);
            $table->decimal('fee_fixed', 18, 2)->default(0);
            $table->foreignId('updated_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->unique('tenant_scope_id');
        });

        Schema::create('billing_topup_notification_webhooks', function (Blueprint $table): void {
            $table->id();
            $table->string('channel', 24)->unique();
            $table->text('endpoint_encrypted');
            $table->text('secret_encrypted')->nullable();
            $table->boolean('enabled')->default(false);
            $table->foreignId('updated_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamps();
        });

        Schema::create('billing_topup_packages', function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('currency', 3);
            $table->decimal('price', 18, 2);
            $table->decimal('credit_amount', 18, 2);
            $table->decimal('bonus_amount', 18, 2)->default(0);
            $table->boolean('active')->default(true);
            $table->foreignId('created_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamps();
        });

        Schema::create('billing_invoices', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->string('number', 40)->unique();
            $table->string('billing_period', 7);
            $table->string('currency', 3);
            $table->decimal('total', 18, 2);
            $table->decimal('paid_amount', 18, 2)->default(0);
            $table->string('status', 20)->default('open');
            $table->timestamp('due_at');
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();
            $table->unique(['tenant_id', 'billing_period']);
        });

        Schema::create('billing_topup_requests', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->string('reference', 40)->unique();
            $table->string('method', 32);
            $table->string('status', 20)->default('pending');
            $table->decimal('claimed_amount', 18, 2);
            $table->decimal('received_amount', 18, 2)->nullable();
            $table->string('currency', 3);
            $table->string('transaction_number', 160);
            $table->date('transferred_at');
            $table->string('receipt_path');
            $table->char('receipt_hash', 64)->unique();
            $table->foreignId('package_id')->nullable()->constrained('billing_topup_packages')->restrictOnDelete();
            $table->foreignId('invoice_id')->nullable()->constrained('billing_invoices')->restrictOnDelete();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->text('review_reason')->nullable();
            $table->string('ledger_idempotency_key', 120)->unique();
            $table->timestamps();
            $table->unique(['method', 'transaction_number']);
            $table->index(['tenant_id', 'status', 'created_at']);
        });

        Schema::create('billing_voucher_batches', function (Blueprint $table): void {
            $table->id();
            $table->string('label');
            $table->unsignedInteger('quantity');
            $table->decimal('value', 18, 2);
            $table->string('currency', 3);
            $table->timestamp('expires_at')->nullable();
            $table->foreignId('restricted_tenant_id')->nullable()->constrained('tenants')->restrictOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();
        });

        Schema::create('billing_vouchers', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('batch_id')->constrained('billing_voucher_batches')->restrictOnDelete();
            $table->char('code_hash', 64)->unique();
            $table->string('currency', 3);
            $table->decimal('value', 18, 2);
            $table->timestamp('expires_at')->nullable();
            $table->foreignId('restricted_tenant_id')->nullable()->constrained('tenants')->restrictOnDelete();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamp('redeemed_at')->nullable();
            $table->foreignId('redeemed_by_tenant_id')->nullable()->constrained('tenants')->restrictOnDelete();
            $table->foreignId('redeemed_by_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->string('ledger_idempotency_key', 120)->unique();
            $table->timestamps();
            $table->unique(['id', 'redeemed_by_tenant_id'], 'billing_voucher_redeemed_once');
        });

        Schema::create('billing_voucher_attempts', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->nullable()->constrained()->restrictOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->char('ip_hash', 64);
            $table->char('code_hash', 64);
            $table->boolean('succeeded')->default(false);
            $table->string('failure_reason', 40)->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['tenant_id', 'created_at']);
            $table->index(['ip_hash', 'created_at']);
        });

        Schema::create('billing_voucher_redemptions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('voucher_id')->unique()->constrained('billing_vouchers')->restrictOnDelete();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('user_id')->constrained('users')->restrictOnDelete();
            $table->foreignId('wallet_transaction_id')->unique()->constrained('billing_wallet_transactions')->restrictOnDelete();
            $table->timestamp('redeemed_at');
        });

        Schema::create('billing_receipt_sequences', function (Blueprint $table): void {
            $table->string('series', 32)->primary();
            $table->unsignedBigInteger('next_number')->default(1);
        });

        Schema::create('billing_credit_receipts', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('wallet_transaction_id')->unique()->constrained('billing_wallet_transactions')->restrictOnDelete();
            $table->string('receipt_number', 40)->unique();
            $table->string('method', 32);
            $table->string('reference', 120);
            $table->foreignId('approved_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('issued_at');
            $table->timestamps();
        });

        Schema::create('billing_payment_audits', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('actor_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->foreignId('tenant_id')->nullable()->constrained()->restrictOnDelete();
            $table->string('action', 80);
            $table->string('subject_type', 80);
            $table->string('subject_id', 100)->nullable();
            $table->json('data')->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['subject_type', 'subject_id']);
        });

        Schema::create('billing_invoice_lines', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('invoice_id')->constrained('billing_invoices')->restrictOnDelete();
            $table->foreignId('wallet_transaction_id')->unique()->constrained('billing_wallet_transactions')->restrictOnDelete();
            $table->string('metric', 50);
            $table->decimal('units', 24, 8);
            $table->decimal('unit_price', 24, 12);
            $table->decimal('amount', 18, 2);
            $table->string('units_data_quality', 16)->default('exact');
            $table->string('amount_data_quality', 16)->default('estimated');
            $table->string('formula', 255);
            $table->json('evidence');
            $table->timestamps();
        });

        Schema::create('billing_gateway_payments', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('package_id')->nullable()->constrained('billing_topup_packages')->restrictOnDelete();
            $table->string('reference', 64)->unique();
            $table->string('provider', 32)->default('paymob');
            $table->string('status', 24)->default('pending');
            $table->decimal('base_amount', 18, 2);
            $table->decimal('fee_amount', 18, 2)->default(0);
            $table->decimal('charged_amount', 18, 2);
            $table->string('currency', 3);
            $table->string('provider_order_id', 120)->nullable()->index();
            $table->string('provider_transaction_id', 120)->nullable()->unique();
            $table->string('checkout_url', 2000)->nullable();
            $table->string('ledger_idempotency_key', 120)->unique();
            $table->timestamp('expires_at')->nullable();
            $table->timestamps();
        });

        Schema::create('billing_gateway_webhooks', function (Blueprint $table): void {
            $table->id();
            $table->string('provider', 32);
            $table->string('event_key', 160)->nullable()->index();
            $table->longText('payload_encrypted');
            $table->boolean('signature_valid')->default(false);
            $table->string('status', 24)->default('received');
            $table->text('failure_reason')->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['provider', 'status']);
        });

        Schema::create('billing_postpaid_settings', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->unique()->constrained()->restrictOnDelete();
            $table->boolean('trusted')->default(false);
            $table->decimal('credit_limit', 18, 2)->default(0);
            $table->unsignedSmallInteger('grace_days')->default(0);
            $table->string('restriction_policy', 24)->default('warn');
            $table->timestamps();
        });

        Schema::create('billing_receivable_accruals', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('wallet_transaction_id')->unique()->constrained('billing_wallet_transactions')->restrictOnDelete();
            $table->string('billing_period', 7);
            $table->decimal('amount', 18, 2);
            $table->string('currency', 3);
            $table->foreignId('invoice_id')->nullable()->constrained('billing_invoices')->restrictOnDelete();
            $table->timestamps();
        });

        Schema::create('billing_overdue_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('invoice_id')->constrained('billing_invoices')->restrictOnDelete();
            $table->string('action', 32);
            $table->timestamp('created_at')->useCurrent();
            $table->unique(['invoice_id', 'action']);
        });
    }

    public function down(): void
    {
        foreach (['billing_overdue_events','billing_receivable_accruals','billing_postpaid_settings','billing_gateway_webhooks','billing_gateway_payments','billing_invoice_lines','billing_topup_requests','billing_invoices','billing_payment_audits','billing_credit_receipts','billing_receipt_sequences','billing_voucher_redemptions','billing_voucher_attempts','billing_vouchers','billing_voucher_batches','billing_topup_packages','billing_topup_notification_webhooks','billing_gateway_fee_settings','billing_transfer_details','billing_method_settings'] as $table) Schema::dropIfExists($table);
    }
};
