<?php

namespace App\Services\Billing;

use Illuminate\Support\Facades\DB;

final class BillingIntegrityService
{
    public function __construct(private readonly BillingAlertService $alerts) {}

    public function verify(): array
    {
        $mismatches = [];
        $wallets = DB::table('billing_wallets as w')->leftJoin('billing_wallet_transactions as t','t.billing_wallet_id','=','w.id')
            ->select('w.id','w.tenant_id','w.balance')->selectRaw('COALESCE(SUM(t.amount),0) AS ledger_total')->groupBy('w.id','w.tenant_id','w.balance')->get();
        foreach ($wallets as $wallet) {
            if (bccomp((string)$wallet->balance,(string)$wallet->ledger_total,2)!==0) $mismatches[]=['type'=>'wallet_balance','tenant_id'=>$wallet->tenant_id,'wallet_id'=>$wallet->id,'wallet_balance'=>$wallet->balance,'ledger_total'=>$wallet->ledger_total];
        }
        $sequenceRules = [
            'REQUEST' => ['table'=>'billing_topup_requests','column'=>'reference','prefix'=>'TOPUP-'],
            'INVOICE' => ['table'=>'billing_invoices','column'=>'number','prefix'=>'INV-[0-9]{4}-'],
            'TOPUP' => ['table'=>'billing_credit_receipts','column'=>'receipt_number','prefix'=>'TR-[0-9]{4}-'],
        ];
        foreach ($sequenceRules as $series=>$rule) {
            $sequence=DB::table('billing_receipt_sequences')->where('series',$series)->value('next_number');
            $numbers=DB::table($rule['table'])->pluck($rule['column']);
            $values=[];
            foreach ($numbers as $number) if (preg_match('/'.$rule['prefix'].'(\d+)$/',(string)$number,$matches)) $values[]=(int)$matches[1];
            $max=$values ? max($values) : 0;
            $count=count($values);
            $next=$sequence===null ? 1 : (int)$sequence;
            if (($count !== $max) || ($next !== $max+1) || ($count > 0 && min($values)!==1)) $mismatches[]=['type'=>'sequence_gap','series'=>$series,'count'=>$count,'minimum'=>$values?min($values):null,'maximum'=>$max,'next_number'=>$next];
        }
        $status=$mismatches ? 'mismatch' : 'healthy';
        $id=DB::table('billing_integrity_runs')->insertGetId(['status'=>$status,'wallets_checked'=>$wallets->count(),'sequences_checked'=>count($sequenceRules),'mismatches'=>count($mismatches),'details'=>json_encode($mismatches,JSON_THROW_ON_ERROR),'ran_at'=>now('UTC'),'created_at'=>now(),'updated_at'=>now()]);
        if ($mismatches) $this->alerts->raise(null,'billing_ledger_integrity_mismatch',null,'Billing wallet ledger or sequential number integrity check failed.',['run_id'=>$id,'mismatches'=>$mismatches],'critical');
        else $this->alerts->resolve(null,'billing_ledger_integrity_mismatch',null);
        return ['id'=>$id,'status'=>$status,'wallets_checked'=>$wallets->count(),'sequences_checked'=>count($sequenceRules),'mismatches'=>$mismatches];
    }
}
