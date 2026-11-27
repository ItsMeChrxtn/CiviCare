import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { FiPlus, FiStar, FiUser, FiUsers } from 'react-icons/fi';
import usePaginatedFetch from '../../hooks/usePaginatedFetch';
import api from '../../utils/api';
import Modal from '../../components/common/Modal';
import Badge from '../../components/common/Badge';
import EmptyState from '../../components/common/EmptyState';
import { CardSkeleton } from '../../components/common/Skeleton';
import { usePreferences } from '../../contexts/PreferencesContext';

const CATEGORIES = ['service', 'official', 'facility', 'system', 'suggestion', 'complaint'];
const TABS = [
  { key: 'community', icon: FiUsers, label: 'feedback.tabCommunity' },
  { key: 'mine', icon: FiUser, label: 'feedback.tabMine' },
];

/** Who wrote it: the resident's name, or "Anonymous" when they chose to hide it (panel revision). */
const Author = ({ f, t }) => {
  const name = f.author?.name || t('feedback.anonymousName');
  return (
    <div className="mb-3 flex items-center gap-2">
      {f.author?.avatar?.url ? (
        <img src={f.author.avatar.url} alt="" className="h-7 w-7 rounded-full object-cover" />
      ) : (
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gray-100 text-xs font-bold text-gray-500 dark:bg-gray-800 dark:text-gray-300">
          {f.author ? name.charAt(0).toUpperCase() : '?'}
        </span>
      )}
      <span className={`text-sm font-semibold ${f.author ? 'text-gray-800 dark:text-gray-100' : 'italic text-gray-500 dark:text-gray-400'}`}>{name}</span>
      {f.isMine && <span className="badge bg-primary-50 text-[10px] text-primary-700 dark:bg-primary-500/10 dark:text-primary-300">{t('feedback.you')}</span>}
    </div>
  );
};

const Feedback = () => {
  const { t } = usePreferences();
  const [tab, setTab] = useState('community');
  const mine = usePaginatedFetch('/feedback', { limit: 20 });
  const community = usePaginatedFetch('/feedback/community', { limit: 20 });
  const { rows, isLoading } = tab === 'mine' ? mine : community;
  const refetch = () => {
    mine.refetch();
    community.refetch();
  };
  const [isOpen, setIsOpen] = useState(false);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm();

  const onSubmit = async (values) => {
    try {
      await api.post('/feedback', values);
      toast.success(t('feedback.thanks'));
      reset();
      setIsOpen(false);
      refetch();
    } catch (err) {
      toast.error(err.response?.data?.message || t('feedback.failed'));
    }
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="page-header !mb-0">
          <p className="page-subtitle">{t('feedback.subtitle')}</p>
        </div>
        <button onClick={() => setIsOpen(true)} className="btn-primary">
          <FiPlus /> {t('feedback.submit')}
        </button>
      </div>

      <div className="mb-5 flex gap-2 border-b border-gray-100 dark:border-gray-800" role="tablist">
        {TABS.map(({ key, icon: Icon, label }) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-2 border-b-2 px-4 py-2 text-sm font-medium transition ${
              tab === key ? 'border-primary-600 text-primary-600' : 'border-transparent text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'
            }`}
          >
            <Icon className="h-4 w-4" /> {t(label)}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : !rows.length ? (
        <EmptyState
          title={t(tab === 'mine' ? 'feedback.noneTitle' : 'feedback.communityNoneTitle')}
          message={t(tab === 'mine' ? 'feedback.noneBody' : 'feedback.communityNoneBody')}
        />
      ) : (
        <div className="space-y-4">
          {rows.map((f) => (
            <div key={f._id} className="card card-hover animate-fadeIn p-5">
              {tab === 'community' && <Author f={f} t={t} />}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="badge bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300 capitalize">{t(`feedback.cat.${f.category}`, null, f.category)}</span>
                  <h3 className="mt-2 font-display font-bold text-gray-900 dark:text-gray-50">{f.subject}</h3>
                </div>
                <Badge status={f.status} />
              </div>
              <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{f.message}</p>
              {f.rating && (
                <div className="mt-2 flex gap-0.5 text-amber-400">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <FiStar key={i} className={i < f.rating ? 'fill-current' : ''} />
                  ))}
                </div>
              )}
              {f.response && (
                <div className="mt-3 rounded-xl border border-primary-100 bg-primary-50 p-3 text-sm dark:border-primary-500/20 dark:bg-primary-500/10">
                  <p className="font-semibold text-primary-700 dark:text-primary-400">{t('feedback.response')}</p>
                  <p className="text-gray-600 dark:text-gray-300">{f.response}</p>
                </div>
              )}
              <p className="mt-2 text-xs text-gray-400">{format(new Date(f.createdAt), 'MMM d, yyyy')}</p>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={isOpen} onClose={() => setIsOpen(false)} title={t('feedback.submit')}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium">{t('feedback.category')}</label>
            <select {...register('category', { required: true })} className="input-field capitalize">
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{t(`feedback.cat.${c}`)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">{t('feedback.subject')}</label>
            <input {...register('subject', { required: true })} className="input-field" />
            {errors.subject && <p className="mt-1 text-xs text-red-500">{t('common.required')}</p>}
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">{t('feedback.message')}</label>
            <textarea rows={4} {...register('message', { required: true })} className="input-field" />
            {errors.message && <p className="mt-1 text-xs text-red-500">{t('common.required')}</p>}
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">{t('feedback.rating')}</label>
            <select {...register('rating')} className="input-field">
              <option value="">{t('feedback.noRating')}</option>
              {[5, 4, 3, 2, 1].map((r) => (
                <option key={r} value={r}>{t('feedback.stars', { count: r })}</option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" {...register('isAnonymous')} className="accent-primary-600" />
            {t('feedback.anonymous')}
          </label>
          <p className="-mt-2 text-xs text-gray-400">{t('feedback.publicNote')}</p>
          <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
            {isSubmitting ? t('common.loading') : t('feedback.submit')}
          </button>
        </form>
      </Modal>
    </div>
  );
};

export default Feedback;
