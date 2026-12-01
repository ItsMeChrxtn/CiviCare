import { useState } from 'react';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { FiCamera, FiUser } from 'react-icons/fi';
import api from '../../utils/api';
import { useAuth } from '../../contexts/AuthContext';
import { usePreferences } from '../../contexts/PreferencesContext';

const Profile = () => {
  const { user, refreshMe } = useAuth();
  const { t } = usePreferences();
  const isResident = user?.role === 'resident';
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: {
      firstName: user?.firstName,
      middleName: user?.middleName,
      lastName: user?.lastName,
      phone: user?.phone,
      occupation: user?.occupation,
      civilStatus: user?.civilStatus,
      // Purok was dropped from registration; older profiles kept their street there.
      street: user?.address?.street || user?.address?.purok || '',
      city: user?.address?.city || (isResident ? 'Noveleta' : ''),
    },
  });
  const [avatarUploading, setAvatarUploading] = useState(false);
  // Panel revision: residents must keep a home address (and a valid mobile number) on their profile.
  const required = isResident ? { required: t('common.required'), validate: (v) => Boolean(String(v || '').trim()) || t('common.required') } : {};
  const missingAddress = isResident && !user?.address?.street;

  const onSubmit = async (values) => {
    try {
      const { street, city, ...rest } = values;
      await api.patch('/users/me', { ...rest, address: { street: street.trim(), city: city.trim(), purok: '' } });
      await refreshMe();
      toast.success(t('profile.updated'));
    } catch (err) {
      toast.error(err.response?.data?.message || t('profile.updateFailed'));
    }
  };

  const handleAvatarChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setAvatarUploading(true);
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      await api.patch('/users/me/avatar', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
      await refreshMe();
      toast.success(t('profile.avatarUpdated'));
    } catch (err) {
      toast.error(err.response?.data?.message || t('profile.avatarFailed'));
    } finally {
      setAvatarUploading(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">{t('nav.profile')}</h1>
        <p className="page-subtitle">{t('profile.subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="card card-hover animate-fadeIn flex flex-col items-center p-6 lg:col-span-1">
          <div className="relative">
            {user?.avatar?.url ? (
              <img src={user.avatar.url} alt="Avatar" className="h-28 w-28 rounded-full object-cover ring-4 ring-primary-50 dark:ring-primary-500/10" />
            ) : (
              <div className="flex h-28 w-28 items-center justify-center rounded-full bg-primary-100 text-primary-700 ring-4 ring-primary-50 dark:bg-primary-500/10 dark:text-primary-400 dark:ring-primary-500/10">
                <FiUser className="h-12 w-12" />
              </div>
            )}
            <label className="absolute bottom-0 right-0 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-primary-600 text-white shadow-soft ring-2 ring-white transition hover:shadow-glow dark:ring-gray-900">
              <FiCamera className="h-4 w-4" />
              <input type="file" accept="image/*" className="hidden" onChange={handleAvatarChange} disabled={avatarUploading} />
            </label>
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-gray-900 dark:text-gray-50">{user?.fullName}</h2>
          <p className="text-sm capitalize text-gray-400">{user?.position || user?.role}</p>
          <p className="mt-1 text-sm text-gray-400">{user?.email}</p>

          {user?.residentId && (
            <div className="mt-6 w-full border-t border-gray-100 pt-6 text-center dark:border-gray-800">
              <p className="text-xs text-gray-400">{user.role === 'resident' ? t('shell.residentId') : t('profile.accountId')}</p>
              <p className="font-mono text-lg font-bold">{user.residentId}</p>
              {user.role === 'resident' && (
                <p className="mt-1 text-xs text-gray-400">
                  {user.isRbiVerified ? t('profile.rbiVerified') : t('profile.rbiNotVerified')}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="card animate-fadeIn p-6 lg:col-span-2">
          <h2 className="mb-4 font-display text-lg font-bold text-gray-900 dark:text-gray-50">{t('profile.edit')}</h2>
          {missingAddress && (
            <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
              {t('profile.addressMissing')}
            </p>
          )}
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">{t('service.firstName')}</label>
                <input {...register('firstName')} className="input-field" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">{t('service.lastName')}</label>
                <input {...register('lastName')} className="input-field" />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">{t('service.middleName')}</label>
              <input {...register('middleName')} className="input-field" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">
                  {t('auth.phone')} {isResident && <span className="text-red-500">*</span>}
                </label>
                <input
                  inputMode="numeric"
                  maxLength={isResident ? 11 : undefined}
                  placeholder="09XXXXXXXXX"
                  {...register('phone', isResident ? { ...required, pattern: { value: /^09\d{9}$/, message: t('reg.contactInvalid') } } : {})}
                  className="input-field"
                />
                {errors.phone && <p className="mt-1 text-xs text-red-500">{errors.phone.message}</p>}
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">{t('profile.occupation')}</label>
                <input {...register('occupation')} className="input-field" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-gray-100 pt-4 dark:border-gray-800">
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">
                  {t('reg.homeAddress')} {isResident && <span className="text-red-500">*</span>}
                </label>
                <input {...register('street', required)} placeholder={t('reg.homeAddressPh')} className="input-field" />
                {errors.street && <p className="mt-1 text-xs text-red-500">{errors.street.message}</p>}
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">
                  {t('profile.city')} {isResident && <span className="text-red-500">*</span>}
                </label>
                <input {...register('city', required)} className="input-field" />
                {errors.city && <p className="mt-1 text-xs text-red-500">{errors.city.message}</p>}
              </div>
            </div>

            <button type="submit" disabled={isSubmitting} className="btn-primary">
              {isSubmitting ? t('common.saving') : t('common.saveChanges')}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default Profile;
