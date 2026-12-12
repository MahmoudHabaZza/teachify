<?php

require __DIR__ . '/../../vendor/autoload.php';
$app = require __DIR__ . '/../../bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$t = App\Models\Tenant::query()
    ->whereHas('domains', function ($q) {
        $q->where('domain', 'like', '%mechanist%');
    })
    ->first();

if (! $t) {
    echo "TENANT_NOT_FOUND\n";
    exit(1);
}

echo "id={$t->id}\n";
echo "name={$t->name}\n";
$mail = (array) data_get($t->settings_json, 'mail', []);
$safe = $mail;
unset($safe['password'], $safe['password_encrypted']);
$safe['password_encrypted_present'] = ! empty($mail['password_encrypted']);
$safe['password_configured'] = ! empty($mail['password_configured']);
echo json_encode($safe, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT) . PHP_EOL;

try {
    if (! empty($mail['password_encrypted'])) {
        Illuminate\Support\Facades\Crypt::decryptString($mail['password_encrypted']);
        echo "decrypt=ok\n";
    } else {
        echo "decrypt=skipped\n";
    }
} catch (Throwable $e) {
    echo 'decrypt=fail ' . $e->getMessage() . PHP_EOL;
}
