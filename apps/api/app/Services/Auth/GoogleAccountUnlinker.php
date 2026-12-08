<?php

namespace App\Services\Auth;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class GoogleAccountUnlinker
{
    /**
     * Release an account identity when deleting its last active tenant membership.
     * The user row is retained as a soft-deleted, anonymized record for historical
     * foreign keys; a later Google signup can create a clean user with the same email.
     */
    public function unlinkIfOrphaned(User $user): bool
    {
        return DB::transaction(function () use ($user): bool {
            $account = User::withTrashed()->lockForUpdate()->find($user->id);

            if (! $account) {
                return false;
            }

            if ($account->platformAdmin()->exists() || $account->memberships()->exists()) {
                return false;
            }

            $originalEmail = $account->email;
            $account->tokens()->delete();

            if (Schema::hasTable('sessions')) {
                DB::table('sessions')->where('user_id', $account->id)->delete();
            }

            if (Schema::hasTable('password_reset_tokens')) {
                DB::table('password_reset_tokens')->where('email', $originalEmail)->delete();
            }

            $account->forceFill([
                'name' => 'Deleted account',
                'email' => 'deleted-google-'.$account->id.'-'.Str::uuid().'@deleted.invalid',
                'google_id' => null,
                'email_verified_at' => null,
                'email_verification_code_hash' => null,
                'email_verification_token_hash' => null,
                'email_verification_expires_at' => null,
                'email_verification_sent_at' => null,
                'email_verification_tenant_id' => null,
                'password' => Hash::make(Str::random(64)),
                'remember_token' => null,
                'avatar' => null,
                'phone' => null,
                'birth_date' => null,
            ])->save();

            if (! $account->trashed()) {
                $account->delete();
            }

            return true;
        });
    }
}
