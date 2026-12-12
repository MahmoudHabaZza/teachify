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
        // If a previous MySQL attempt created all tables but lacked permission
        // to install the final trigger, make the retry safe.
        if (Schema::hasTable('billing_alerts')) {
            $this->createImmutableTriggers('bunny_raw_snapshots');
            return;
        }

        Schema::create('tenant_bunny_settings', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->unique()->constrained()->restrictOnDelete();
            $table->string('library_id', 64)->unique();
            $table->text('library_api_key');
            $table->string('stream_api_host', 255)->default('video.bunnycdn.com');
            $table->boolean('approved_premium_encoding')->default(false);
            $table->boolean('approved_transcribing')->default(false);
            $table->boolean('approved_enterprise_drm')->default(false);
            $table->boolean('enabled')->default(true);
            $table->timestamp('last_synced_at')->nullable();
            $table->string('last_sync_status', 32)->nullable();
            $table->text('last_sync_error')->nullable();
            $table->timestamps();
        });

        Schema::create('bunny_raw_snapshots', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->nullable()->constrained()->restrictOnDelete();
            $table->string('scope', 64);
            $table->string('endpoint', 255);
            $table->json('request_params')->nullable();
            $table->timestamp('range_from')->nullable();
            $table->timestamp('range_to')->nullable();
            $table->json('payload');
            $table->longText('raw_body');
            $table->char('payload_hash', 64);
            $table->timestamp('fetched_at');
            $table->unsignedSmallInteger('http_status');
            $table->timestamps();
            $table->index(['tenant_id', 'scope', 'fetched_at']);
            $table->index(['scope', 'fetched_at']);
        });

        Schema::create('usage_snapshots', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->date('usage_date');
            $table->string('metric', 40);
            $table->string('subject_type', 24)->default('library');
            $table->string('subject_id', 128)->default('library');
            $table->decimal('value', 30, 8);
            $table->string('unit', 24);
            $table->string('data_quality', 16);
            $table->text('method');
            $table->foreignId('source_snapshot_id')->constrained('bunny_raw_snapshots')->restrictOnDelete();
            $table->timestamp('observed_at');
            $table->timestamps();
            $table->unique(['tenant_id', 'usage_date', 'metric', 'subject_type', 'subject_id'], 'usage_snapshot_period_subject_unique');
            $table->index(['tenant_id', 'usage_date', 'metric']);
        });

        Schema::create('pricing_versions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->nullable()->constrained()->restrictOnDelete();
            $table->string('metric', 40);
            $table->decimal('unit_price', 24, 12);
            $table->decimal('markup_percent', 12, 6)->default(0);
            $table->string('currency', 3);
            $table->string('unit', 24);
            $table->timestamp('effective_from');
            $table->timestamp('effective_to')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->json('meta')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'metric', 'effective_from']);
        });

        Schema::create('bunny_region_mappings', function (Blueprint $table): void {
            $table->id();
            $table->string('geo_key', 100)->unique();
            $table->string('billing_region', 100);
            $table->string('mapping_status', 16)->default('unconfirmed');
            $table->text('confirmation_source')->nullable();
            $table->timestamp('updated_by_at')->nullable();
            $table->foreignId('updated_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamps();
        });

        Schema::create('charge_previews', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->string('billing_period', 7);
            $table->string('metric', 40);
            $table->string('watermark', 64);
            $table->decimal('units', 30, 8);
            $table->decimal('unit_price', 24, 12)->nullable();
            $table->decimal('markup_percent', 12, 6)->default(0);
            $table->decimal('amount', 24, 8)->nullable();
            $table->string('data_quality', 16)->default('exact');
            $table->string('units_data_quality', 16)->default('exact');
            $table->string('amount_data_quality', 16)->nullable();
            $table->string('currency', 3)->nullable();
            $table->string('status', 24)->default('shadow');
            $table->string('hold_reason', 100)->nullable();
            $table->foreignId('source_snapshot_id')->nullable()->constrained('bunny_raw_snapshots')->restrictOnDelete();
            $table->foreignId('pricing_version_id')->nullable()->constrained('pricing_versions')->restrictOnDelete();
            $table->json('calculation_inputs')->nullable();
            $table->timestamp('held_since')->nullable();
            $table->timestamps();
            $table->unique(['tenant_id', 'billing_period', 'metric', 'watermark'], 'charge_preview_idempotency_unique');
            $table->index(['tenant_id', 'billing_period', 'status']);
        });

        Schema::create('reconciliation_runs', function (Blueprint $table): void {
            $table->id();
            $table->string('scope', 32)->default('daily');
            $table->string('billing_period', 7)->nullable();
            $table->string('status', 24);
            $table->decimal('expected_bandwidth_bytes', 30, 8)->nullable();
            $table->decimal('account_bandwidth_bytes', 30, 8)->nullable();
            $table->decimal('bandwidth_variance_bytes', 30, 8)->nullable();
            $table->decimal('expected_storage_bytes', 30, 8)->nullable();
            $table->decimal('account_storage_bytes', 30, 8)->nullable();
            $table->decimal('storage_variance_bytes', 30, 8)->nullable();
            $table->decimal('expected_amount', 24, 8)->nullable();
            $table->decimal('account_amount', 24, 8)->nullable();
            $table->decimal('amount_variance', 24, 8)->nullable();
            $table->string('currency', 3)->nullable();
            $table->decimal('tolerance', 24, 8)->default(0);
            $table->json('affected_periods')->nullable();
            $table->json('details')->nullable();
            $table->timestamp('ran_at');
            $table->timestamps();
            $table->index(['billing_period', 'status', 'ran_at']);
        });

        Schema::create('billing_runtime_settings', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->nullable()->constrained()->restrictOnDelete();
            // 0 is the explicit global scope so uniqueness works on MySQL/SQLite,
            // where UNIQUE indexes permit multiple NULL tenant IDs.
            $table->unsignedBigInteger('tenant_scope_id')->default(0);
            $table->string('key', 80);
            $table->text('value');
            $table->foreignId('updated_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->unique(['tenant_scope_id', 'key'], 'billing_runtime_settings_tenant_key_unique');
        });

        Schema::create('billing_mode_audits', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->nullable()->constrained()->restrictOnDelete();
            $table->foreignId('actor_id')->constrained('users')->restrictOnDelete();
            $table->string('previous_mode', 16);
            $table->string('new_mode', 16);
            $table->text('confirmation');
            $table->timestamp('created_at');
            $table->index(['tenant_id', 'created_at']);
        });

        Schema::create('bunny_invoice_checks', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->nullable()->constrained()->restrictOnDelete();
            $table->string('billing_period', 7);
            $table->unsignedBigInteger('pull_zone_id')->nullable();
            $table->decimal('invoice_amount', 24, 8);
            $table->decimal('reported_monthly_usage', 24, 8)->nullable();
            $table->decimal('variance', 24, 8)->nullable();
            $table->string('data_quality', 16)->default('exact');
            $table->string('currency', 3);
            $table->foreignId('created_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'billing_period']);
        });

        Schema::create('bunny_feature_violations', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->string('feature', 48);
            $table->string('observed_value', 128)->nullable();
            $table->foreignId('source_snapshot_id')->constrained('bunny_raw_snapshots')->restrictOnDelete();
            $table->timestamp('detected_at');
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'resolved_at', 'detected_at']);
        });

        Schema::create('billing_alerts', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->nullable()->constrained()->restrictOnDelete();
            $table->string('alert_type', 48);
            $table->string('billing_period', 7)->nullable();
            $table->string('severity', 16)->default('warning');
            $table->text('message');
            $table->json('details')->nullable();
            $table->timestamp('first_raised_at');
            $table->timestamp('last_raised_at');
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'resolved_at', 'severity']);
            $table->index(['alert_type', 'billing_period', 'resolved_at']);
        });

        $this->createImmutableTriggers('bunny_raw_snapshots');
    }

    public function down(): void
    {
        $this->dropImmutableTriggers('bunny_raw_snapshots');
        Schema::dropIfExists('bunny_feature_violations');
        Schema::dropIfExists('billing_alerts');
        Schema::dropIfExists('bunny_invoice_checks');
        Schema::dropIfExists('billing_runtime_settings');
        Schema::dropIfExists('billing_mode_audits');
        Schema::dropIfExists('reconciliation_runs');
        Schema::dropIfExists('charge_previews');
        Schema::dropIfExists('pricing_versions');
        Schema::dropIfExists('bunny_region_mappings');
        Schema::dropIfExists('usage_snapshots');
        Schema::dropIfExists('bunny_raw_snapshots');
        Schema::dropIfExists('tenant_bunny_settings');
    }

    private function createImmutableTriggers(string $table): void
    {
        $name = $table.'_immutable';
        match (DB::getDriverName()) {
            'sqlite' => $this->createSqliteImmutableTriggers($table, $name),
            'mysql' => $this->createMysqlImmutableTriggers($table, $name),
            'pgsql' => $this->createPostgresImmutableTriggers($table, $name),
            default => throw new \RuntimeException('Raw snapshot immutability triggers are unsupported for this database driver.'),
        };
    }

    private function createSqliteImmutableTriggers(string $table, string $name): void
    {
        DB::unprepared("CREATE TRIGGER {$name}_update BEFORE UPDATE ON {$table} BEGIN SELECT RAISE(ABORT, 'raw Bunny snapshots are immutable'); END");
        DB::unprepared("CREATE TRIGGER {$name}_delete BEFORE DELETE ON {$table} BEGIN SELECT RAISE(ABORT, 'raw Bunny snapshots are immutable'); END");
    }

    private function createMysqlImmutableTriggers(string $table, string $name): void
    {
        try {
            DB::unprepared("CREATE TRIGGER {$name}_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'raw Bunny snapshots are immutable'");
            DB::unprepared("CREATE TRIGGER {$name}_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'raw Bunny snapshots are immutable'");
        } catch (\Illuminate\Database\QueryException $exception) {
            if (($exception->errorInfo[1] ?? null) !== 1419) {
                throw $exception;
            }

            DB::unprepared("DROP TRIGGER IF EXISTS {$name}_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$name}_delete");
            Log::warning('MySQL denied Bunny snapshot trigger creation (1419); application model guards remain active. Enable log_bin_trust_function_creators to add database-level guards.');
        }
    }

    private function createPostgresImmutableTriggers(string $table, string $name): void
    {
        DB::unprepared("CREATE FUNCTION reject_bunny_raw_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'raw Bunny snapshots are immutable'; RETURN OLD; END; $$");
        DB::unprepared("CREATE TRIGGER {$name}_update BEFORE UPDATE ON {$table} FOR EACH ROW EXECUTE FUNCTION reject_bunny_raw_mutation()");
        DB::unprepared("CREATE TRIGGER {$name}_delete BEFORE DELETE ON {$table} FOR EACH ROW EXECUTE FUNCTION reject_bunny_raw_mutation()");
    }

    private function dropImmutableTriggers(string $table): void
    {
        $name = $table.'_immutable';
        if (DB::getDriverName() === 'pgsql') {
            DB::unprepared("DROP TRIGGER IF EXISTS {$name}_update ON {$table}");
            DB::unprepared("DROP TRIGGER IF EXISTS {$name}_delete ON {$table}");
            DB::unprepared('DROP FUNCTION IF EXISTS reject_bunny_raw_mutation()');
            return;
        }

        DB::unprepared("DROP TRIGGER IF EXISTS {$name}_update");
        DB::unprepared("DROP TRIGGER IF EXISTS {$name}_delete");
    }
};
