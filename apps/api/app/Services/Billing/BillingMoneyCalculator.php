<?php

namespace App\Services\Billing;

use InvalidArgumentException;

final class BillingMoneyCalculator
{
    /** Decimal half-up rounding; input/output remain strings, never binary floats. */
    public function multiply(string $units, string $unitPrice, string $markupPercent = '0', int $scale = 8): string
    {
        foreach ([$units, $unitPrice, $markupPercent] as $number) {
            if (! preg_match('/^-?\d+(?:\.\d+)?$/', $number)) throw new InvalidArgumentException('Money inputs must be decimal strings.');
        }

        $base = bcmul($units, $unitPrice, $scale + 8);
        $markupFactor = bcadd('1', bcdiv($markupPercent, '100', $scale + 8), $scale + 8);
        return $this->roundHalfUp(bcmul($base, $markupFactor, $scale + 8), $scale);
    }

    public function roundHalfUp(string $value, int $scale): string
    {
        $negative = str_starts_with($value, '-');
        $absolute = $negative ? substr($value, 1) : $value;
        [$integer, $fraction] = array_pad(explode('.', $absolute, 2), 2, '');
        $fraction = str_pad($fraction, $scale + 1, '0');
        $kept = substr($fraction, 0, $scale);
        $roundDigit = (int) ($fraction[$scale] ?? '0');
        $rounded = $integer.($scale > 0 ? '.'.$kept : '');
        if ($roundDigit >= 5) {
            $increment = $scale > 0 ? '0.'.str_repeat('0', max(0, $scale - 1)).'1' : '1';
            $rounded = bcadd($rounded, $increment, $scale);
        }

        return $negative && bccomp($rounded, '0', $scale) !== 0 ? '-'.$rounded : $rounded;
    }
}
