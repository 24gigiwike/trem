import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Bookmark,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  MessageSquare,
  Search,
  User,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getAccountTypeLabel, type EnquiryRecord, type PropertyListing, type PublicAccountRole } from '../../shared/types';
import { getVerificationMeta } from '../../shared/verification';
import { SUBSCRIPTION_PLANS } from '../../shared/commercial';
import { PropertyCard } from '../../components/PropertyCard';

type AccountTab = 'overview' | 'saved' | 'enquiries' | 'profile';

export function SeekerPortalPage({ initialTab = 'overview' }: { initialTab?: AccountTab }) {
  const {
    user,
    vendorProfile,
    subscription,
    savedIds,
    isVendor,
    logout,
    updateProfile,
    changePassword,
    upgradeAccountType,
    apiFetch,
  } = useApp();
  const navigate = useNavigate();

  const [tab, setTab] = useState<AccountTab>(initialTab);
  const [savedProps, setSavedProps] = useState<PropertyListing[]>([]);
  const [enquiries, setEnquiries] = useState<EnquiryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [firstName, setFirstName] = useState(user?.firstName || '');
  const [lastName, setLastName] = useState(user?.lastName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdMsg, setPwdMsg] = useState('');
  const [pwdErr, setPwdErr] = useState('');

  const [upgradingRole, setUpgradingRole] = useState(false);
  const [roleMsg, setRoleMsg] = useState('');
  const [roleErr, setRoleErr] = useState('');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!user) return;
    setFirstName(user.firstName);
    setLastName(user.lastName);
    setPhone(user.phone);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    setLoadError('');
    Promise.all([
      apiFetch<{ saved: PropertyListing[] }>('/api/seeker/saved'),
      apiFetch<{ enquiries: EnquiryRecord[] }>('/api/seeker/enquiries'),
    ])
      .then(([savedRes, enqRes]) => {
        if (!active) return;
        setSavedProps(savedRes.saved || []);
        setEnquiries(enqRes.enquiries || []);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to load your account data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id, savedIds, apiFetch]);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg('');
    setProfileErr('');
    try {
      await updateProfile({ firstName, lastName, phone });
      setProfileMsg('Profile details saved.');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg('');
    setPwdErr('');
    if (newPassword.length < 8) {
      setPwdErr('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwdErr('New passwords do not match.');
      return;
    }
    setPwdSaving(true);
    try {
      await changePassword(currentPassword, newPassword);
      setPwdMsg('Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err) {
      setPwdErr(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setPwdSaving(false);
    }
  };

  const handleUpgrade = async (targetRole: PublicAccountRole) => {
    setUpgradingRole(true);
    setRoleMsg('');
    setRoleErr('');
    try {
      await upgradeAccountType(targetRole);
      setRoleMsg(`Account type updated to ${getAccountTypeLabel(targetRole)}. Your existing data has been preserved.`);
    } catch (err) {
      setRoleErr(err instanceof Error ? err.message : 'Could not update account type.');
    } finally {
      setUpgradingRole(false);
    }
  };

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center">
        <div className="h-32 rounded-lg bg-white border border-[#DCE3F0] animate-pulse" />
      </div>
    );
  }

  const verifMeta = vendorProfile ? getVerificationMeta(vendorProfile.verificationStatus) : null;
  const currentNormalizedRole =
    user.role === 'vendor' ? 'owner' : user.role === 'agency' ? 'estate_agent' : user.role;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="bg-[#071336] text-white rounded-lg p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-[#1B3688]">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#E8C547]">
            {getAccountTypeLabel(user.role)} Account
          </span>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl mt-1">
            Welcome, {user.firstName} {user.lastName}
          </h1>
          <p className="text-xs text-slate-300 mt-1">{user.email} · {user.phone}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isVendor && (
            <Link
              to="/vendor/dashboard"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md bg-white text-[#0B1B48] text-xs font-bold"
            >
              <span>Vendor Workspace</span>
              <ArrowUpRight className="w-4 h-4" />
            </Link>
          )}
          <Link
            to="/explore"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md bg-[#E8C547] text-[#0B1B48] text-xs font-bold"
          >
            <Search className="w-4 h-4" />
            <span>Explore Properties</span>
          </Link>
          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate('/');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md bg-white/10 hover:bg-white/20 text-white text-xs font-bold"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { key: 'overview', label: 'Overview', icon: Compass },
          { key: 'saved', label: `Saved Properties (${savedProps.length})`, icon: Bookmark },
          { key: 'enquiries', label: `Enquiries (${enquiries.length})`, icon: MessageSquare },
          { key: 'profile', label: 'My Profile', icon: User },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key as AccountTab)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-bold border transition-colors ${
                tab === t.key ? 'bg-[#0B1B48] text-white border-[#0B1B48]' : 'bg-white text-[#334155] border-[#DCE3F0]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {loadError && (
        <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{loadError}</div>
      )}

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-lg border border-[#DCE3F0] p-5">
              <div className="text-xs font-bold text-[#5A6782]">Saved Properties</div>
              <div className="font-display font-extrabold text-3xl text-[#0B1B48] mt-1 tabular-nums">{savedProps.length}</div>
            </div>
            <div className="bg-white rounded-lg border border-[#DCE3F0] p-5">
              <div className="text-xs font-bold text-[#5A6782]">Submitted Enquiries</div>
              <div className="font-display font-extrabold text-3xl text-[#0B1B48] mt-1 tabular-nums">{enquiries.length}</div>
            </div>
            <div className="bg-white rounded-lg border border-[#DCE3F0] p-5">
              <div className="text-xs font-bold text-[#5A6782]">Account Type</div>
              <div className="font-display font-extrabold text-xl text-[#0B1B48] mt-1">{getAccountTypeLabel(user.role)}</div>
              {subscription && (
                <div className="text-[11px] font-semibold text-[#1B3688] mt-1">
                  Plan: {SUBSCRIPTION_PLANS[subscription.planCode]?.shortName}
                </div>
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display font-bold text-lg text-[#0B1B48]">Recently Saved Properties</h2>
              <button type="button" onClick={() => setTab('saved')} className="text-xs font-bold text-[#1B3688] hover:underline">
                View All →
              </button>
            </div>
            {loading ? (
              <div className="h-64 rounded-lg bg-white border border-[#DCE3F0] animate-pulse" />
            ) : savedProps.length === 0 ? (
              <div className="bg-white rounded-lg border border-[#DCE3F0] p-8 text-center text-sm text-[#5A6782]">
                No saved properties yet. Browse verified listings and bookmark your favorites.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {savedProps.slice(0, 3).map((p) => (
                  <PropertyCard key={p.id} property={p} />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'saved' && (
        <div>
          {savedProps.length === 0 ? (
            <div className="bg-white rounded-lg border border-[#DCE3F0] p-12 text-center space-y-3">
              <h3 className="font-display font-bold text-lg">Your Saved Watchlist is Empty</h3>
              <p className="text-xs text-[#5A6782]">Bookmark properties while exploring to compare them here.</p>
              <Link to="/explore" className="inline-block px-5 py-2.5 rounded-md bg-[#0B1B48] text-white text-xs font-bold">
                Explore Properties
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {savedProps.map((p) => (
                <PropertyCard key={p.id} property={p} />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'enquiries' && (
        <div className="bg-white rounded-lg border border-[#DCE3F0] overflow-hidden">
          {enquiries.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#5A6782]">No enquiries or inspections submitted yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F4F6FA] border-b border-[#DCE3F0] text-[#5A6782] uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Property / Ref</th>
                    <th className="py-3 px-4">Vendor</th>
                    <th className="py-3 px-4">Type & Schedule</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Submitted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3F0]">
                  {enquiries.map((e) => (
                    <tr key={e.id} className="hover:bg-[#F4F6FA]/60">
                      <td className="py-3 px-4 font-semibold text-[#0B1B48]">
                        {e.propertyRef ? (
                          <Link to={`/properties/${e.propertyRef}`} className="hover:underline">
                            {e.propertyRef} — {e.propertyTitle}
                          </Link>
                        ) : (
                          e.propertyTitle
                        )}
                      </td>
                      <td className="py-3 px-4">{e.vendorName}</td>
                      <td className="py-3 px-4">
                        <span className="capitalize font-semibold">{e.enquiryType}</span>
                        {e.inspectionDate && (
                          <span className="block text-[11px] text-[#5A6782]">
                            {e.inspectionDate} · {e.inspectionSession} ({e.tourPreference})
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-[#EEF2FA] text-[#1B3688] font-bold uppercase text-[10px]">
                          {e.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[#5A6782] tabular-nums">{new Date(e.createdAt).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Edit Basic Profile */}
          <form onSubmit={handleProfileSave} className="bg-white rounded-lg border border-[#DCE3F0] p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-[#0B1B48]">Personal Information</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">First Name</label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-3 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Last Name</label>
                <input
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-3 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Email Address</label>
              <input
                type="email"
                disabled
                value={user.email}
                className="w-full px-3 py-2 rounded-md bg-[#EEF2FA] border border-[#DCE3F0] text-sm text-[#5A6782]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Phone Number</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
              />
            </div>
            {profileErr && (
              <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                {profileErr}
              </div>
            )}
            {profileMsg && (
              <div className="p-2.5 rounded-md bg-[#DCFCE7] text-[#15803D] text-xs font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>{profileMsg}</span>
              </div>
            )}
            <button type="submit" disabled={savingProfile} className="px-5 py-2.5 rounded-md bg-[#0B1B48] text-white text-xs font-bold disabled:opacity-60">
              {savingProfile ? 'Saving...' : 'Save Changes'}
            </button>
          </form>

          <div className="space-y-6">
            {/* Change Password */}
            <form onSubmit={handlePasswordChange} className="bg-white rounded-lg border border-[#DCE3F0] p-6 space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#1B3688]" />
                <h2 className="font-display font-bold text-lg text-[#0B1B48]">Change Password</h2>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Current Password</label>
                <div className="relative">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full px-3 py-2 pr-10 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5A6782]"
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">New Password</label>
                  <input
                    type={showPwd ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 characters"
                    className="w-full px-3 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Confirm New Password</label>
                  <input
                    type={showPwd ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
              </div>
              {pwdErr && <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">{pwdErr}</div>}
              {pwdMsg && (
                <div className="p-2.5 rounded-md bg-[#DCFCE7] text-[#15803D] text-xs font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{pwdMsg}</span>
                </div>
              )}
              <button type="submit" disabled={pwdSaving} className="px-5 py-2.5 rounded-md bg-[#0B1B48] text-white text-xs font-bold disabled:opacity-60">
                {pwdSaving ? 'Updating...' : 'Update Password'}
              </button>
            </form>

            {/* Account Type & Verification Summary */}
            <div className="bg-white rounded-lg border border-[#DCE3F0] p-6 space-y-3">
              <h2 className="font-display font-bold text-base text-[#0B1B48]">Account Type & Status</h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded bg-[#EEF2FA] text-[#1B3688] font-bold">
                  {getAccountTypeLabel(user.role)}
                </span>
                {verifMeta && (
                  <span className={`px-2.5 py-1 rounded text-[11px] font-bold ${verifMeta.badgeClass}`}>
                    {verifMeta.shortLabel}
                  </span>
                )}
              </div>

              {user.role !== 'admin' && (
                <div className="pt-3 border-t border-[#DCE3F0] space-y-3">
                  <p className="text-xs text-[#5A6782]">
                    Manage your account type below. All saved properties, enquiries, and listings remain preserved when you switch.
                    Company verification eligibility applies to <strong>Estate Agent</strong> and <strong>Developer</strong> accounts.
                  </p>
                  {vendorProfile?.companyLocked && (
                    <div className="p-2.5 rounded-md bg-[#FEF9C3] border border-[#E8C547] text-[11px] font-semibold text-[#854D0E]">
                      Your verified company profile is locked. Contact Help &amp; Support to request changes that affect company verification.
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {(['seeker', 'owner', 'estate_agent', 'developer'] as PublicAccountRole[])
                      .filter((r) => r !== currentNormalizedRole)
                      .map((targetRole) => (
                        <button
                          key={targetRole}
                          type="button"
                          disabled={upgradingRole || Boolean(vendorProfile?.companyLocked && (targetRole === 'seeker' || targetRole === 'owner'))}
                          onClick={() => handleUpgrade(targetRole)}
                          className="px-3.5 py-2 rounded-md bg-[#EEF2FA] hover:bg-[#0B1B48] hover:text-white text-[#0B1B48] text-xs font-bold transition-colors disabled:opacity-50"
                        >
                          Switch to {getAccountTypeLabel(targetRole)}
                        </button>
                      ))}
                  </div>
                  {roleErr && <p className="text-xs font-semibold text-red-600">{roleErr}</p>}
                  {roleMsg && <p className="text-xs font-semibold text-[#15803D]">{roleMsg}</p>}
                </div>
              )}

              {isVendor && (
                <div className="pt-3 border-t border-[#DCE3F0] flex flex-wrap gap-2 text-xs">
                  <Link to="/vendor/subscription" className="px-3.5 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] font-bold text-[#0B1B48]">
                    Subscription
                  </Link>
                  <Link to="/vendor/verification" className="px-3.5 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] font-bold text-[#0B1B48]">
                    Verification
                  </Link>
                  <Link to="/vendor/support" className="px-3.5 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] font-bold text-[#0B1B48]">
                    Help & Support
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
