import { useMemo } from 'react';
import useSetting from './useSetting';
import { SERVICE_DOCUMENTS, registerDocumentLabels } from '../utils/constants';

/**
 * Documents residents can request: the two built-in ones plus any the barangay added in
 * System Settings > Categories (panel revision). `all` also keeps types that were switched off,
 * so older requests still show their proper name.
 */
const useServiceDocuments = () => {
  const [custom] = useSetting('documentTypes');
  return useMemo(() => {
    const list = Array.isArray(custom) ? custom : [];
    registerDocumentLabels(list);
    return {
      offered: [...SERVICE_DOCUMENTS, ...list.filter((d) => d.active !== false).map(({ value, label }) => ({ value, label }))],
      all: [...SERVICE_DOCUMENTS, ...list.map(({ value, label }) => ({ value, label }))],
      isLoading: custom === undefined,
    };
  }, [custom]);
};

export default useServiceDocuments;
