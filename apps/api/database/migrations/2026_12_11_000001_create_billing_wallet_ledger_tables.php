<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // The application already has `wallets` and `wallet_transactions` for
        // student course purchases. Keep the SaaS billing ledger physically
        // separate so the two balances and authorization boundaries cannot mix.
        // MySQL DDL is not transactional, so the table creation remains safe
        // to retry if the server disallows trigger creation.
        if (! Schema::hasTable('billing_wallets')) {
            Schema::create('billing_wallets', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->unique()->constrained()->restrictOnDelete();
            $table->decimal('balance', 18, 2)->default(0);
            $table->string('currency', 3)->default('EGP');
            $table->timestamps();
            $table->unique(['id', 'tenant_id'], 'billing_wallet_id_tenant_unique');
            });
        }

        if (! Schema::hasTable('billing_wallet_transactions')) {
            Schema::create('billing_wallet_transactions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('billing_wallet_id');
            $table->string('type', 32);
            // Signed amount: credits are positive, deductions are negative.
            $table->decimal('amount', 18, 2);
            $table->decimal('balance_after', 18, 2);
            $table->string('currency', 3);
            $table->string('reference', 100)->nullable();
            $table->text('reason')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->unsignedBigInteger('source_snapshot_id')->nullable();
            $table->string('idempotency_key', 100)->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->foreign(['billing_wallet_id', 'tenant_id'], 'billing_wallet_tx_wallet_tenant_fk')
                ->references(['id', 'tenant_id'])->on('billing_wallets')->restrictOnDelete();

            $table->unique(['tenant_id', 'idempotency_key'], 'billing_wallet_tx_idempotency_unique');
            $table->unique(['tenant_id', 'reference'], 'billing_wallet_tx_reference_unique');
            $table->index(['tenant_id', 'created_at']);
            $table->index(['tenant_id', 'type', 'created_at']);
            });
        }

        $this->createImmutableLedgerGuards();
    }

    public function down(): void
    {
        $this->dropImmutableLedgerGuards();
        Schema::dropIfExists('billing_wallet_transactions');
        Schema::dropIfExists('billing_wallets');
    }

    private function createImmutableLedgerGuards(): void
    {
        match (DB::getDriverName()) {
            'sqlite' => $this->createSqliteGuards(),
            'mysql' => $this->createMysqlGuards(),
            'pgsql' => $this->createPostgresGuards(),
            default => throw new \RuntimeException('Immutable billing ledger triggers are not implemented for this database driver.'),
        };
    }

    private function createSqliteGuards(): void
    {
        DB::unprepared("CREATE TRIGGER billing_wallet_transactions_no_update BEFORE UPDATE ON billing_wallet_transactions BEGIN SELECT RAISE(ABORT, 'billing wallet ledger is immutable'); END");
        DB::unprepared("CREATE TRIGGER billing_wallet_transactions_no_delete BEFORE DELETE ON billing_wallet_transactions BEGIN SELECT RAISE(ABORT, 'billing wallet ledger is immutable'); END");
    }

    private function createMysqlGuards(): void
    {
        try {
            DB::unprepared("CREATE TRIGGER billing_wallet_transactions_no_update BEFORE UPDATE ON billing_wallet_transactions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'billing wallet ledger is immutable'");
            DB::unprepared("CREATE TRIGGER billing_wallet_transactions_no_delete BEFORE DELETE ON billing_wallet_transactions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'billing wallet ledger is immutable'");
        } catch (\Illuminate\Database\QueryException $exception) {
            if (($exception->errorInfo[1] ?? null) !== 1419) {
                throw $exception;
            }

            DB::unprepared('DROP TRIGGER IF EXISTS billing_wallet_transactions_no_update');
            DB::unprepared('DROP TRIGGER IF EXISTS billing_wallet_transactions_no_delete');
            Log::warning('MySQL denied billing ledger trigger creation (1419); application model guards remain active. Enable log_bin_trust_function_creators to add database-level guards.');
        }
    }

    private function createPostgresGuards(): void
    {
        DB::unprepared("CREATE FUNCTION reject_billing_wallet_ledger_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'billing wallet ledger is immutable'; RETURN OLD; END; $$");
        DB::unprepared("CREATE TRIGGER billing_wallet_transactions_no_update BEFORE UPDATE ON billing_wallet_transactions FOR EACH ROW EXECUTE FUNCTION reject_billing_wallet_ledger_mutation()");
        DB::unprepared("CREATE TRIGGER billing_wallet_transactions_no_delete BEFORE DELETE ON billing_wallet_transactions FOR EACH ROW EXECUTE FUNCTION reject_billing_wallet_ledger_mutation()");
    }

    private function dropImmutableLedgerGuards(): void
    {
        match (DB::getDriverName()) {
            'sqlite', 'mysql' => DB::unprepared('DROP TRIGGER IF EXISTS billing_wallet_transactions_no_update'),
            'pgsql' => DB::unprepared('DROP TRIGGER IF EXISTS billing_wallet_transactions_no_update ON billing_wallet_transactions'),
            default => null,
        };

        match (DB::getDriverName()) {
            'sqlite', 'mysql' => DB::unprepared('DROP TRIGGER IF EXISTS billing_wallet_transactions_no_delete'),
            'pgsql' => DB::unprepared('DROP TRIGGER IF EXISTS billing_wallet_transactions_no_delete ON billing_wallet_transactions'),
            default => null,
        };

        if (DB::getDriverName() === 'pgsql') {
            DB::unprepared('DROP FUNCTION IF EXISTS reject_billing_wallet_ledger_mutation()');
        }
    }
};
