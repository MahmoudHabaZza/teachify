<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ContentTranslation extends Model
{
    protected $fillable = [
        'source_hash',
        'source_locale',
        'target_locale',
        'source_text',
        'translated_text',
        'provider',
    ];

    /**
     * Stable fingerprint for a source string. Includes the locale pair so the
     * same text can be cached independently per direction.
     */
    public static function fingerprint(string $text, string $source, string $target): string
    {
        return hash('sha256', $source.'|'.$target.'|'.$text);
    }
}
