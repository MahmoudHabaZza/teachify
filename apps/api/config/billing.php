<?php

return [
    'charging_mode' => env('BILLING_CHARGING_MODE', 'shadow'),
    'currency' => env('BILLING_CURRENCY', 'USD'),
    'period_timezone' => env('BILLING_PERIOD_TIMEZONE', 'UTC'),
    'period_boundary' => env('BILLING_PERIOD_BOUNDARY', 'calendar_month'),
    'reconciliation_tolerance' => env('BILLING_RECONCILIATION_TOLERANCE', '0'),
    'reconciliation_tolerance_bytes' => env('BILLING_RECONCILIATION_TOLERANCE_BYTES', '0'),
    'max_hold_hours' => (int) env('BILLING_MAX_HOLD_HOURS', 72),
    'freshness_minutes' => (int) env('BILLING_FRESHNESS_MINUTES', 180),
    'storage_bytes_per_gb' => env('BILLING_STORAGE_BYTES_PER_GB'),
    'prices' => [
        'storage_per_gb_month' => env('BILLING_PRICE_STORAGE_PER_GB_MONTH'),
        'monthly_usage_unit_price' => env('BILLING_PRICE_BUNNY_MONTHLY_USAGE'),
    ],
    'bunny' => [
        'stream_host' => env('BUNNY_STREAM_API_HOST', 'video.bunnycdn.com'),
        'connect_timeout' => (int) env('BUNNY_API_CONNECT_TIMEOUT', 5),
        'timeout' => (int) env('BUNNY_API_TIMEOUT', 20),
        'max_attempts' => (int) env('BUNNY_API_MAX_ATTEMPTS', 4),
        'backoff_base_ms' => (int) env('BUNNY_API_BACKOFF_BASE_MS', 250),
    ],
    'bunny_prepaid' => [
        'low_balance_threshold_usd' => env('BUNNY_PREPAID_LOW_BALANCE_THRESHOLD_USD', '2.00'),
        'zero_balance_policy' => env('BUNNY_PREPAID_ZERO_BALANCE_POLICY', 'block_both'),
        'sync_interval_minutes' => (int) env('BUNNY_PREPAID_SYNC_INTERVAL_MINUTES', 30),
    ],
    'region_mapping' => [],
];
