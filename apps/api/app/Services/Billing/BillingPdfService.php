<?php

namespace App\Services\Billing;

use App\Models\Tenant;
use Mpdf\Config\ConfigVariables;
use Mpdf\Config\FontVariables;
use Mpdf\Mpdf;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

final class BillingPdfService
{
    public function render(string $title, Tenant $tenant, array $rows, string $locale = 'ar'): string
    {
        $locale = $locale === 'en' ? 'en' : 'ar';
        $tempDir = storage_path('framework/mpdf');
        if (! is_dir($tempDir) && ! mkdir($tempDir, 0770, true) && ! is_dir($tempDir)) {
            throw new \RuntimeException('Unable to initialize the private PDF temporary directory.');
        }
        $brand = (array) (DB::table('billing_document_branding')->first() ?: []);
        $logo = null;
        if (! empty($brand['logo_path']) && Storage::disk('local')->exists($brand['logo_path'])) {
            $logo = Storage::disk('local')->path($brand['logo_path']);
        }
        $fontConfig = (new FontVariables())->getDefaults();
        $config = (new ConfigVariables())->getDefaults();
        $fontDir = array_merge($config['fontDir'], [resource_path('fonts')]);
        $fontData = $fontConfig['fontdata'];
        $fontData['cairo'] = ['R' => 'Cairo-Regular.ttf', 'useOTL' => 0xFF, 'useKashida' => 75];
        $mpdf = new Mpdf([
            'mode' => 'utf-8', 'format' => 'A4',
            'fontDir' => $fontDir, 'fontdata' => $fontData, 'default_font' => 'cairo',
            'tempDir' => $tempDir, 'autoScriptToLang' => true,
            'autoLangToFont' => true, 'defaultPagebreakType' => 'slice',
        ]);
        // Keep text streams inspectable by PDF readers and support reliable
        // content validation without changing the rendered output.
        $mpdf->SetCompression(false);
        $mpdf->SetDirectionality($locale === 'ar' ? 'rtl' : 'ltr');
        $mpdf->SetTitle($title);
        $mpdf->SetSubject(implode(' | ', array_map(static fn ($label, $value): string => (string) $label.': '.(string) $value, array_keys($rows), array_values($rows))));
        $mpdf->SetAuthor((string) ($brand['legal_name'] ?? config('app.name')));
        $labels = $locale === 'ar'
            ? ['tenant' => 'العميل', 'business' => 'بيانات المنشأة', 'address' => 'العنوان', 'tax' => 'الرقم الضريبي', 'details' => 'التفاصيل', 'item' => 'البند', 'value' => 'القيمة', 'issued' => 'تاريخ الإصدار UTC']
            : ['tenant' => 'Tenant', 'business' => 'Business details', 'address' => 'Address', 'tax' => 'Tax ID', 'details' => 'Details', 'item' => 'Item', 'value' => 'Value', 'issued' => 'Issued UTC'];
        $html = '<html lang="'.$locale.'"><head><meta charset="utf-8"><style>body{font-family:cairo,sans-serif;color:#172033;font-size:11pt}h1{font-size:20pt;margin:0 0 14px;color:#123b63}.brand{border-bottom:2px solid #0f766e;padding-bottom:12px;margin-bottom:20px}.brand img{height:50px;max-width:180px;object-fit:contain}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #d7dee8;padding:8px;text-align:start}th{background:#edf3f8}.muted{color:#5b6675;font-size:9pt}.total{font-size:14pt;font-weight:bold;background:#f0fdfa}</style></head><body dir="'.($locale === 'ar' ? 'rtl' : 'ltr').'">';
        $html .= '<div class="brand">'.($logo ? '<img src="'.e($logo).'" alt="">' : '').'<strong>'.e((string) ($brand['legal_name'] ?? config('app.name'))).'</strong>';
        if (! empty($brand['address'])) $html .= '<div>'.e((string) $brand['address']).'</div>';
        if (! empty($brand['tax_id'])) $html .= '<div>'.$labels['tax'].': '.e((string) $brand['tax_id']).'</div>';
        $html .= '</div><h1>'.e($title).'</h1><p>'.$labels['tenant'].': '.e((string) $tenant->name).'</p>';
        $html .= '<p class="muted">'.$labels['issued'].': '.e(now('UTC')->format('Y-m-d H:i:s')).'</p><table><thead><tr><th>'.$labels['item'].'</th><th>'.$labels['value'].'</th></tr></thead><tbody>';
        foreach ($rows as $label => $value) {
            $html .= '<tr'.(str_contains(strtolower((string) $label), 'total') || str_contains((string) $label, 'الإجمالي') ? ' class="total"' : '').'><td>'.e((string) $label).'</td><td>'.e((string) $value).'</td></tr>';
        }
        $html .= '</tbody></table><p class="muted">'.($locale === 'ar' ? 'تعتمد القيم على سجل الفوترة الداخلي ولقطات المصدر الموضحة في البيان.' : 'Values are based on the platform billing ledger and source snapshots identified in this statement.').'</p></body></html>';
        $mpdf->WriteHTML($html);
        return $mpdf->Output('', 'S');
    }
}
