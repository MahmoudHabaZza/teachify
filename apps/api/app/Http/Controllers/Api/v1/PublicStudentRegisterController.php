<?php

namespace App\Http\Controllers\Api\v1;

use App\Http\Controllers\Controller;
use App\Models\Role;
use App\Models\TenantUser;
use App\Models\User;
use App\Services\Auth\PublicEmailVerificationService;
use App\Services\AvatarGenerator;
use App\Support\StudentFields;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class PublicStudentRegisterController extends Controller
{
    public function register(Request $request, PublicEmailVerificationService $verification): JsonResponse
    {
        $tenant = currentTenant();

        if (! $tenant || $tenant->status !== 'active') {
            throw ValidationException::withMessages([
                'tenant' => ['الأكاديمية غير متاحة.'],
            ]);
        }

        $phoneInputs = [];
        foreach (['phone', 'parent_phone'] as $field) {
            if ($request->has($field)) {
                $phoneInputs[$field] = $this->normalizePhoneInput((string) $request->input($field));
            }
        }
        $request->merge($phoneInputs);

        $phoneRule = 'regex:/^\\+?[0-9](?:[0-9\\s().-]{5,23}[0-9])$/';
        $optionalRules = StudentFields::rulesFor($tenant->id);
        if (array_key_exists('parent_phone', $optionalRules)) {
            $optionalRules['parent_phone'][] = $phoneRule;
        }

        $rules = [
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email:rfc', 'max:255'],
            'email_notifications_enabled' => ['nullable', 'boolean'],
            'phone' => ['required', 'string', 'max:50', $phoneRule],
            'password' => ['required', 'string', 'min:8'],
            'password_confirmation' => ['required', 'string', 'same:password'],
        ] + $optionalRules;
        $validated = Validator::make($request->all(), $rules)->validate();

        $tenantId = $tenant->id;
        // Only fields enabled for this platform are persisted.
        $studentAttributes = StudentFields::onlyEnabled($tenantId, $validated);
        $phone = trim((string) $validated['phone']);
        $email = mb_strtolower(trim((string) $validated['email']));

        $existingUser = User::withTrashed()->whereRaw('LOWER(email) = ?', [$email])->first();
        if ($existingUser) {
            $deletedMembership = TenantUser::onlyTrashed()
                ->where('tenant_id', $tenantId)
                ->where('user_id', $existingUser->id)
                ->first();

            if ($deletedMembership) {
                if ($deletedMembership->deletion_banned) {
                    throw ValidationException::withMessages([
                        'email' => ['تم حظر هذا الحساب من الأكاديمية. يرجى التواصل مع الإدارة.'],
                    ]);
                }

                if (app(\App\Services\Auth\GoogleAccountUnlinker::class)->unlinkIfOrphaned($existingUser)) {
                    // The old identity was anonymized, so continue as a new signup.
                    $existingUser = null;
                } else {
                    // The identity is still used by another tenant. Reuse it and
                    // restore only this tenant's removed student membership.
                    if ($existingUser->trashed()) {
                        $existingUser->restore();
                    }
                    $existingUser->forceFill(['password' => Hash::make($validated['password'])])->save();

                    DB::transaction(function () use ($deletedMembership, $tenantId, $phone, $studentAttributes): void {
                        $deletedMembership->restore();
                        $deletedMembership->fill(array_merge([
                            'status' => 'active',
                            'deletion_banned' => false,
                            'phone' => $phone,
                            'joined_at' => now(),
                        ], $studentAttributes))->save();

                        $studentRole = Role::where('tenant_id', $tenantId)->where('slug', 'student')->first();
                        if ($studentRole) {
                            $deletedMembership->roles()->syncWithoutDetaching([
                                $studentRole->id => ['tenant_id' => $tenantId],
                            ]);
                        }

                    });

                    $verification->issue($existingUser, $tenant);

                    return response()->json([
                        'message' => 'تمت استعادة التسجيل. يرجى تفعيل البريد الإلكتروني لإكمال الدخول.',
                        'verification_required' => true,
                        'email' => $email,
                    ], 200);
                }
            }
        }

        if ($existingUser) {
            if ($existingUser->email_verified_at) {
                throw ValidationException::withMessages([
                    'email' => ['هذا البريد الإلكتروني مستخدم بالفعل.'],
                ]);
            }

            $phoneMembership = TenantUser::query()
                ->where('tenant_id', $tenantId)
                ->where('phone', $phone)
                ->first();
            if ($phoneMembership && (int) $phoneMembership->user_id !== (int) $existingUser->id) {
                throw ValidationException::withMessages([
                    'phone' => ['هذا الرقم مسجل بالفعل في هذه الأكاديمية.'],
                ]);
            }

            $membership = DB::transaction(function () use ($tenantId, $existingUser, $studentAttributes, $phone) {
                // Unverified accounts may already have a soft-deleted tenant
                // membership. Include trashed rows so the unique
                // (tenant_id, user_id) key is reused instead of causing a
                // duplicate-key 500 when registration is retried.
                $membership = TenantUser::withTrashed()->firstOrCreate(
                    ['tenant_id' => $tenantId, 'user_id' => $existingUser->id],
                    array_merge([
                        'status' => 'active',
                        'phone' => $phone,
                        'avatar' => AvatarGenerator::generate($studentAttributes['gender'] ?? null, $existingUser->id),
                        'joined_at' => now(),
                    ], $studentAttributes),
                );
                if ($membership->trashed()) {
                    throw ValidationException::withMessages([
                        'email' => ['تم حذف هذا الحساب من الأكاديمية. يرجى التواصل مع الإدارة إذا كنت تحتاج إلى استعادة الوصول.'],
                    ]);
                }
                $studentRole = Role::where('tenant_id', $tenantId)->where('slug', 'student')->first();
                if ($studentRole) {
                    $membership->roles()->syncWithoutDetaching([$studentRole->id => ['tenant_id' => $tenantId]]);
                }

                return $membership;
            });

            try {
                $verification->resend($existingUser, $tenant);
                $msg = 'هذا البريد الإلكتروني مسجل بالفعل لكنه غير مفعّل. أعدنا إرسال رمز التفعيل.';
            } catch (\Illuminate\Validation\ValidationException $e) {
                $msg = 'هذا البريد الإلكتروني مسجل بالفعل لكنه غير مفعّل. تحقق من بريدك الإلكتروني أو انتظر قليلًا قبل إعادة الإرسال.';
            } catch (\Throwable $e) {
                $msg = 'هذا البريد الإلكتروني مسجل بالفعل لكنه غير مفعّل. يرجى استخدام رمز التفعيل الذي تم إرساله سابقًا.';
            }

            return response()->json([
                'message' => $msg,
                'verification_required' => true,
                'email' => $email,
            ], 200);
        }

        $existingMembership = TenantUser::query()
            ->where('tenant_id', $tenantId)
            ->where('phone', $phone)
            ->exists();
        if ($existingMembership) {
            throw ValidationException::withMessages([
                'phone' => ['هذا الرقم مسجل بالفعل في هذه الأكاديمية.'],
            ]);
        }

        try {
            [$user, $membership] = DB::transaction(function () use ($tenantId, $validated, $email, $phone, $studentAttributes) {
                $user = User::create([
                    'name' => trim($validated['name']),
                    'email' => $email,
                    'password' => Hash::make($validated['password']),
                ]);

                $membership = TenantUser::create(array_merge([
                    'tenant_id' => $tenantId,
                    'user_id' => $user->id,
                    'status' => 'active',
                    'phone' => $phone,
                    'avatar' => AvatarGenerator::generate($studentAttributes['gender'] ?? null, $user->id),
                    'joined_at' => now(),
                ], $studentAttributes));

                $studentRole = Role::where('tenant_id', $tenantId)->where('slug', 'student')->first();
                if ($studentRole) {
                    $membership->roles()->attach($studentRole->id, ['tenant_id' => $tenantId]);
                }

                $emailEnabled = array_key_exists('email_notifications_enabled', $validated)
                    ? (bool) $validated['email_notifications_enabled']
                    : true;
                foreach (['session.scheduled', 'session.rescheduled', 'session.cancelled'] as $type) {
                    \App\Models\NotificationPreference::updateOrCreate(
                        ['tenant_id' => $tenantId, 'tenant_user_id' => $membership->id, 'notification_type' => $type],
                        ['in_app_enabled' => true, 'email_enabled' => $emailEnabled, 'whatsapp_enabled' => false],
                    );
                }

                return [$user, $membership];
            }, 3);
        } catch (QueryException $exception) {
            $sqlState = $exception->errorInfo[0] ?? null;
            if (! in_array($sqlState, ['23000', '23505'], true)) {
                throw $exception;
            }

            if (User::query()->whereRaw('LOWER(email) = ?', [$email])->exists()) {
                throw ValidationException::withMessages([
                    'email' => ['هذا البريد الإلكتروني مستخدم بالفعل. سجّل الدخول أو استخدم بريدًا آخر.'],
                ]);
            }

            if (TenantUser::query()->where('tenant_id', $tenantId)->where('phone', $phone)->exists()) {
                throw ValidationException::withMessages([
                    'phone' => ['هذا الرقم مسجل بالفعل في هذه الأكاديمية.'],
                ]);
            }

            throw $exception;
        }

        $verification->issue($user, $tenant);

        return response()->json([
            'message' => 'تم إنشاء الحساب. يرجى تفعيل بريدك الإلكتروني لإكمال التسجيل.',
            'verification_required' => true,
            'email' => $email,
        ], 201);
    }

    private function normalizePhoneInput(string $phone): string
    {
        $digits = [
            '٠' => '0', '١' => '1', '٢' => '2', '٣' => '3', '٤' => '4',
            '٥' => '5', '٦' => '6', '٧' => '7', '٨' => '8', '٩' => '9',
            '۰' => '0', '۱' => '1', '۲' => '2', '۳' => '3', '۴' => '4',
            '۵' => '5', '۶' => '6', '۷' => '7', '۸' => '8', '۹' => '9',
        ];
        $normalized = strtr($phone, $digits);

        return trim((string) preg_replace('/[\\x{00A0}\\x{202F}\\x{2007}]/u', ' ', $normalized));
    }
}
