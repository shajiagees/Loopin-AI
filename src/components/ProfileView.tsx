import React, { useState } from 'react';
import {
  EmailAuthProvider,
  linkWithCredential,
  updatePassword,
  type User,
} from 'firebase/auth';
import { Accessibility, BadgeCheck, Check, KeyRound, LogOut, Palette, Shield, User as UserIcon } from 'lucide-react';
import { COLLEGE_CITY, COLLEGE_ID, COLLEGE_NAME } from '../seedData';
import { updatePrivateProfile, updatePublicProfile } from '../services/campusDb';
import {
  formatRoleLabel,
  type UserPrivateProfile,
  type UserPublicProfile,
  type UserRole,
} from '../types';

interface ProfileViewProps {
  user: User;
  authenticatedRole: UserRole;
  activeViewRole: UserRole;
  onChangePreviewRole: (role: UserRole) => void;
  publicProfile: UserPublicProfile;
  privateProfile: UserPrivateProfile;
  onSignOut: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  authenticatedRole,
  activeViewRole,
  onChangePreviewRole,
  publicProfile,
  privateProfile,
  onSignOut,
}) => {
  const [displayName, setDisplayName] = useState(publicProfile.displayName);
  const [registerNumber, setRegisterNumber] = useState(publicProfile.registerNumber || '');
  const [designation, setDesignation] = useState(
    publicProfile.designation || formatRoleLabel(authenticatedRole)
  );
  const [department, setDepartment] = useState(publicProfile.department || '');
  const [requestedRoleDraft, setRequestedRoleDraft] = useState<UserRole>(
    publicProfile.requestedRole || authenticatedRole
  );
  const [savedNotice, setSavedNotice] = useState(false);
  const [roleRequestNotice, setRoleRequestNotice] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [passwordNotice, setPasswordNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
  const isVerifiedAccount = publicProfile.verificationStatus !== 'pending';

  async function saveAccountDetails(e: React.FormEvent) {
    e.preventDefault();
    await updatePublicProfile(user.uid, {
      displayName: displayName.trim() || publicProfile.displayName,
      registerNumber: registerNumber.trim().slice(0, 40),
      designation: designation.trim().slice(0, 60),
      collegeId: COLLEGE_ID,
      collegeName: COLLEGE_NAME,
      department: department.trim(),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  }

  async function submitRoleRequest(e: React.FormEvent) {
    e.preventDefault();
    await updatePublicProfile(user.uid, {
      requestedRole: requestedRoleDraft,
      designation: designation.trim().slice(0, 60),
      ...(requestedRoleDraft !== authenticatedRole ? { verificationStatus: 'pending' } : {}),
    });
    setRoleRequestNotice(
      `Verification request for "${formatRoleLabel(requestedRoleDraft)} (${designation})" sent to DCCE Admin.`
    );
    setTimeout(() => setRoleRequestNotice(null), 5000);
  }

  async function handleSavePersonalPassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordNotice(null);
    if (newPassword.length < 6) {
      setPasswordNotice({ ok: false, text: 'Personal password must be at least 6 characters.' });
      return;
    }
    try {
      if (hasPasswordProvider) {
        await updatePassword(user, newPassword);
        setPasswordNotice({ ok: true, text: 'Personal login password updated.' });
      } else if (user.email) {
        const cred = EmailAuthProvider.credential(user.email, newPassword);
        await linkWithCredential(user, cred);
        setPasswordNotice({
          ok: true,
          text: `Personal password linked! You can now sign in with ${user.email} and this password.`,
        });
      }
      setNewPassword('');
    } catch (err) {
      setPasswordNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to update personal password (try signing in again).',
      });
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Profile & Personalization
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Manage your campus identity, theme appearance, accessibility scaling, and dashboard layout.
          </p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg whitespace-nowrap shrink-0 self-start"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Account Details */}
        <form
          onSubmit={(e) => void saveAccountDetails(e)}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <UserIcon className="w-4 h-4 text-indigo-600" />
              Campus Identity Profile
            </h2>
            <span
              className={`inline-flex items-center gap-1 text-xs font-semibold ${
                isVerifiedAccount
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-orange-600 dark:text-orange-400'
              }`}
            >
              <BadgeCheck className="w-3.5 h-3.5" />
              {isVerifiedAccount ? 'Verified' : 'Pending Verification'}
            </span>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              College Register Number / Staff ID
            </label>
            <input
              type="text"
              required
              value={registerNumber}
              onChange={(e) => setRegisterNumber(e.target.value)}
              placeholder="e.g. 410722104001 or DCCE-HOD-CSE"
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Account Login Email (Private)
            </label>
            <input
              type="text"
              disabled
              value={privateProfile.email}
              className="w-full px-3 py-2 text-sm bg-slate-100 dark:bg-slate-800/60 text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Full Name
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Designation (e.g. HOD, Dean, Staff, Student)
              </label>
              <input
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="e.g. HOD / Dean / Student"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Institution
            </label>
            <input
              type="text"
              disabled
              value={`${COLLEGE_NAME} (${COLLEGE_CITY})`}
              className="w-full px-3 py-2 text-sm bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Department / Program
            </label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
          >
            {savedNotice ? <Check className="w-3.5 h-3.5" /> : null}
            {savedNotice ? 'Profile Saved' : 'Save Account Settings'}
          </button>
        </form>

        {/* Appearance & Accessibility */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Palette className="w-4 h-4 text-indigo-600" />
            Theme & Home Personalization
          </h2>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Theme Mode
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(['light', 'dark'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => void updatePrivateProfile(user.uid, { themeMode: mode })}
                  className={`py-2 text-xs font-medium rounded-lg border capitalize ${
                    privateProfile.themeMode === mode
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {mode} Mode
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Accent Color
            </span>
            <div className="grid grid-cols-4 gap-2">
              {(['indigo', 'emerald', 'amber', 'rose'] as const).map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => void updatePrivateProfile(user.uid, { accentColor: col })}
                  className={`py-2 text-xs font-medium rounded-lg border capitalize ${
                    privateProfile.accentColor === col
                      ? 'border-slate-900 dark:border-white bg-slate-100 dark:bg-slate-800 font-semibold'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {col}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Home Dashboard Layout
            </span>
            <select
              value={privateProfile.homeLayout}
              onChange={(e) =>
                void updatePrivateProfile(user.uid, {
                  homeLayout: e.target.value as UserPrivateProfile['homeLayout'],
                })
              }
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="balanced">Balanced Campus Overview</option>
              <option value="focus_lumi">Events & Reminders Focus</option>
              <option value="commute_first">Commute & Bus First</option>
            </select>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Accessibility className="w-3.5 h-3.5" />
              Accessibility Controls
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {(['compact', 'default', 'large'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => void updatePrivateProfile(user.uid, { fontSize: sz })}
                  className={`py-1.5 text-xs font-medium rounded-lg border capitalize ${
                    privateProfile.fontSize === sz
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {sz} Text
                </button>
              ))}
            </div>
            <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 pt-1">
              <span>High Contrast Mode</span>
              <input
                type="checkbox"
                checked={privateProfile.highContrast}
                onChange={(e) =>
                  void updatePrivateProfile(user.uid, { highContrast: e.target.checked })
                }
                className="rounded border-slate-300"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Role & Security Boundary Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Verified Role & Access Scope
            </h2>
          </div>
          <span className="text-xs font-mono text-slate-600 dark:text-slate-300">
            Authenticated Role: {formatRoleLabel(authenticatedRole)}
          </span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Loopin AI at {COLLEGE_NAME} supports Student, Staff, Club Staff, Transport Department, and Admin roles with permissions verified on the server and in Firestore Security Rules.
        </p>

        {authenticatedRole !== 'college_admin' && (
          <form
            onSubmit={(e) => void submitRoleRequest(e)}
            className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300 shrink-0">
                Request Campus Role Access:
              </label>
              <select
                value={requestedRoleDraft}
                onChange={(e) => setRequestedRoleDraft(e.target.value as UserRole)}
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="student">Student</option>
                <option value="staff">Staff (Faculty / Dept)</option>
                <option value="club_coordinator">Club Staff</option>
                <option value="transport_admin">Transport Department</option>
                <option value="college_admin">Admin (HOD / Dean)</option>
              </select>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg whitespace-nowrap shrink-0"
              >
                Submit Role Request
              </button>
            </div>
            {publicProfile.requestedRole && publicProfile.requestedRole !== authenticatedRole && (
              <p className="text-xs text-orange-600 dark:text-orange-400">
                Pending Admin verification for: <strong>{formatRoleLabel(publicProfile.requestedRole)}</strong>
              </p>
            )}
            {roleRequestNotice && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">{roleRequestNotice}</p>
            )}
          </form>
        )}

        {/* Personal Password Management */}
        <form
          onSubmit={(e) => void handleSavePersonalPassword(e)}
          className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 shrink-0">
              <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
              {hasPasswordProvider ? 'Change Personal Password:' : 'Set Personal Login Password:'}
            </label>
            <input
              type="password"
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 6 characters..."
              className="flex-1 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <button
              type="submit"
              className="px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap shrink-0"
            >
              {hasPasswordProvider ? 'Update Password' : 'Link Personal Password'}
            </button>
          </div>
          {passwordNotice && (
            <p className={`text-xs ${passwordNotice.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
              {passwordNotice.text}
            </p>
          )}
        </form>

        {authenticatedRole === 'college_admin' && (
          <div className="pt-2 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Preview Dashboard Perspective:
            </span>
            {([
              { id: 'student' as UserRole, label: 'Student' },
              { id: 'staff' as UserRole, label: 'Staff' },
              { id: 'club_coordinator' as UserRole, label: 'Club Staff' },
              { id: 'transport_admin' as UserRole, label: 'Transport Department' },
              { id: 'college_admin' as UserRole, label: 'Admin (HOD / Dean)' },
            ]).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onChangePreviewRole(r.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                  activeViewRole === r.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
