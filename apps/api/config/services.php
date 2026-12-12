<?php

return [

    'platform' => [
        'domain' => env('PLATFORM_DOMAIN', 'platform-domain'),
        'domain_check_secret' => env('DOMAIN_CHECK_SECRET'),
    ],

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
    ],

    'bunny' => [
        'api_key' => env('BUNNY_API_KEY'),
    ],

    'billing_paymob' => [
        'enabled' => (bool) env('BILLING_PAYMOB_ENABLED', false),
        'environment' => env('BILLING_PAYMOB_ENVIRONMENT', 'test'),
        'api_key' => env('BILLING_PAYMOB_API_KEY'),
        'hmac_secret' => env('BILLING_PAYMOB_HMAC_SECRET'),
        'integration_id' => env('BILLING_PAYMOB_INTEGRATION_ID'),
        'iframe_id' => env('BILLING_PAYMOB_IFRAME_ID'),
        'fee_percent' => env('BILLING_PAYMOB_FEE_PERCENT', '0'),
        'fee_fixed' => env('BILLING_PAYMOB_FEE_FIXED', '0.00'),
        'fee_enabled' => (bool) env('BILLING_PAYMOB_FEE_ENABLED', false),
    ],

    'libretranslate' => [
        'url' => env('LIBRETRANSLATE_URL', 'http://127.0.0.1:5000'),
        'timeout' => (int) env('LIBRETRANSLATE_TIMEOUT', 60),
    ],

];
