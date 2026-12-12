<?php

namespace App\Services\Bunny\Exceptions;

use App\Services\Bunny\DTO\BunnyApiResponse;
use RuntimeException;

class BunnyApiException extends RuntimeException
{
    public function __construct(public readonly BunnyApiResponse $response)
    {
        parent::__construct("Bunny returned HTTP {$response->status} for {$response->endpoint}.");
    }
}
