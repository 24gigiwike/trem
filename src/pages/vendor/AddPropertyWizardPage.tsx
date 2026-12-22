import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  FileText,
  ImagePlus,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  FeatureCategory,
  LegalDocStatus,
  LegalTitleDocType,
  PropertyCategory,
  PropertyFeatureItem,
  PropertyLegalDocument,
  PropertyPurpose,
  ShortletDetails,
} from '../../shared/types';
import {
  CORE_INFRASTRUCTURE_PRESETS,
  PROPERTY_AMENITY_PRESETS,
  SHORTLET_AMENITY_PRESETS,
  normalizeFeaturesList,
  splitPropertyFeatures,
} from '../../shared/features';
import {
  ALLOWED_LEGAL_DOC_MIME_TYPES,
  LEGAL_TITLE_DOC_CATEGORIES,
  MAX_LEGAL_DOC_SIZE_BYTES,
  REQUIRED_LEGAL_DOC_TYPES,
  getLegalDocStatusMeta,
  getLegalTitleCategoryLabel,
} from '../../shared/legalDocs';
import { PortalShell } from '../../components/PortalShell';
import { SafeImage } from '../../components/SafeImage';
import { PriceDisplay } from '../../components/PriceDisplay';

const WIZARD_STEPS = [
  'Classification',
  'Location',
  'Specs',
  'Pricing',
  'Title & Features',
  'Media',
  'Contacts',
  'Preview',
  'Publish',
];

const CURATED_GALLERY_ASSETS = [
  '/src/assets/images/prop_lekki_villa_1795687716839.jpg',
  '/src/assets/images/prop_interior_living_1795687721080.jpg',
  '/src/assets/images/prop_interior_kitchen_1795687720007.jpg',
  '/src/assets/images/prop_vi_plaza_1795687717957.jpg',
  '/src/assets/images/prop_maitama_residence_1795687719224.jpg',
  '/src/assets/images/prop_ikoyi_penthouse_1795687717853.jpg',
  '/src/assets/images/prop_epe_landbank_1795687718861.jpg',
  '/src/assets/images/prop_owerri_buybuild_1795687718799.jpg',
];

const COUNTRY_SUGGESTIONS = [
  'Nigeria',
  'Ghana',
  'Kenya',
  'South Africa',
  'Rwanda',
  'Egypt',
  'Morocco',
  'United Kingdom',
  'United States',
  'United Arab Emirates',
];

export function AddPropertyWizardPage() {
  const { vendorProfile, subscription, user, apiFetch } = useApp();
  const { id: paramEditId } = useParams();
  const [searchParams] = useSearchParams();
  const editId = paramEditId || searchParams.get('edit');
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Canonical 9-step form state
  const [title, setTitle] = useState('');
  const [purpose, setPurpose] = useState<PropertyPurpose>('buy');
  const [category, setCategory] = useState<PropertyCategory>('residential');
  const [subcategory, setSubcategory] = useState('Detached Smart Villa');
  const [description, setDescription] = useState('');

  const [address, setAddress] = useState('');
  const [buildingNumber, setBuildingNumber] = useState('');
  const [corridor, setCorridor] = useState('');
  const [lga, setLga] = useState('Eti-Osa');
  const [city, setCity] = useState('Lagos');
  const [state, setState] = useState('Lagos');
  const [country, setCountry] = useState('Nigeria');

  const [bedrooms, setBedrooms] = useState(4);
  const [bathrooms, setBathrooms] = useState(5);
  const [areaSqm, setAreaSqm] = useState(600);
  const [garageBays, setGarageBays] = useState(3);
  const [yearBuilt, setYearBuilt] = useState(2024);
  const [smartIot, setSmartIot] = useState(true);

  const [priceNgn, setPriceNgn] = useState(210000000);
  const [priceUnit, setPriceUnit] = useState('Outright');

  // Conditional shortlet stay fields (used only when purpose === 'shortlet')
  const [maxGuests, setMaxGuests] = useState(4);
  const [minStayNights, setMinStayNights] = useState(1);
  const [checkInTime, setCheckInTime] = useState('2:00 PM');
  const [checkOutTime, setCheckOutTime] = useState('12:00 PM');
  const [availableFrom, setAvailableFrom] = useState('');
  const [availableTo, setAvailableTo] = useState('');
  const [availabilityNote, setAvailabilityNote] = useState('');
  const [weeklyRateNgn, setWeeklyRateNgn] = useState('');
  const [monthlyRateNgn, setMonthlyRateNgn] = useState('');

  const [titleDocType, setTitleDocType] = useState('Certificate of Occupancy (C of O)');
  const [surveyPlanNo, setSurveyPlanNo] = useState('');
  const [bureauFileNo, setBureauFileNo] = useState('');
  const [features, setFeatures] = useState<PropertyFeatureItem[]>(() =>
    normalizeFeaturesList(undefined, ['24/7 Power Supply', 'Interlocked Paved Roads', '24/7 Armed Estate Security'])
  );

  // Custom infrastructure / amenity builder state
  const [customCategory, setCustomCategory] = useState<FeatureCategory>('infrastructure');
  const [customName, setCustomName] = useState('');
  const [customDescription, setCustomDescription] = useState('');
  const [editingFeatureId, setEditingFeatureId] = useState<string | null>(null);
  const [featureError, setFeatureError] = useState('');

  const [images, setImages] = useState<string[]>([CURATED_GALLERY_ASSETS[0]]);
  const [videoUrl, setVideoUrl] = useState('');

  // Private legal title document state (separate from public images & Verified Agent KYC)
  interface PendingLegalDoc {
    tempId: string;
    docType: LegalTitleDocType;
    fileName: string;
    mimeType: string;
    fileSize: number;
    dataBase64: string;
  }
  const [legalDocs, setLegalDocs] = useState<PropertyLegalDocument[]>([]);
  const [pendingLegalDocs, setPendingLegalDocs] = useState<PendingLegalDoc[]>([]);
  const [legalDocStatus, setLegalDocStatus] = useState<LegalDocStatus>('not_submitted');
  const [legalDocNote, setLegalDocNote] = useState('');
  const [legalUploadingDoc, setLegalUploadingDoc] = useState<LegalTitleDocType | null>(null);
  const [legalUploadProgress, setLegalUploadProgress] = useState<number>(0);
  const [legalDocError, setLegalDocError] = useState('');
  const [legalDocMsg, setLegalDocMsg] = useState('');
  const [submittingLegalDocs, setSubmittingLegalDocs] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{ title: string; fileName: string; mimeType: string; url: string } | null>(null);

  useEffect(() => {
    if (!editId) return;
    let active = true;
    setError('');
    apiFetch<{ property: import('../../shared/types').PropertyListing }>(`/api/vendor/properties/${editId}`)
      .then(({ property: p }) => {
        if (!active || !p) return;
        setTitle(p.title);
        setPurpose(p.purpose);
        setCategory(p.category);
        setSubcategory(p.subcategory);
        setDescription(p.description);
        setAddress(p.address);
        setBuildingNumber(p.buildingNumber || '');
        setCorridor(p.corridor);
        setLga(p.lga);
        setCity(p.city);
        setState(p.state);
        setCountry(p.country || 'Nigeria');
        setBedrooms(p.bedrooms);
        setBathrooms(p.bathrooms);
        setAreaSqm(p.areaSqm);
        setGarageBays(p.garageBays);
        setYearBuilt(p.yearBuilt);
        setSmartIot(p.smartIot);
        setPriceNgn(p.priceNgn);
        setPriceUnit(p.priceUnit);
        if (p.shortletDetails) {
          setMaxGuests(p.shortletDetails.maxGuests || 4);
          setMinStayNights(p.shortletDetails.minStayNights || 1);
          setCheckInTime(p.shortletDetails.checkInTime || '2:00 PM');
          setCheckOutTime(p.shortletDetails.checkOutTime || '12:00 PM');
          setAvailableFrom(p.shortletDetails.availableFrom || '');
          setAvailableTo(p.shortletDetails.availableTo || '');
          setAvailabilityNote(p.shortletDetails.availabilityNote || '');
          setWeeklyRateNgn(p.shortletDetails.weeklyRateNgn ? String(p.shortletDetails.weeklyRateNgn) : '');
          setMonthlyRateNgn(p.shortletDetails.monthlyRateNgn ? String(p.shortletDetails.monthlyRateNgn) : '');
        }
        setTitleDocType(p.titleDocType);
        setSurveyPlanNo(p.surveyPlanNo);
        setBureauFileNo(p.bureauFileNo);
        setLegalDocStatus(p.legalDocStatus || 'not_submitted');
        setLegalDocNote(p.legalDocNote || '');
        setFeatures(normalizeFeaturesList(p.features, p.amenities));
        setImages(p.images);
        setVideoUrl(p.videoUrl);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load listing for editing.');
      });

    apiFetch<{ legalDocStatus: LegalDocStatus; legalDocNote: string; documents: PropertyLegalDocument[] }>(
      `/api/vendor/properties/${editId}/legal-docs`
    )
      .then((res) => {
        if (!active) return;
        setLegalDocs(res.documents || []);
        if (res.legalDocStatus) setLegalDocStatus(res.legalDocStatus);
        if (res.legalDocNote !== undefined) setLegalDocNote(res.legalDocNote);
      })
      .catch(() => {
        // Ignore if empty or unavailable on initial load
      });

    return () => {
      active = false;
    };
  }, [editId, apiFetch]);

  const healthScore = useMemo(() => {
    let score = 20;
    if (title.trim().length >= 10) score += 10;
    if (address.trim().length >= 6 && state.trim()) score += 15;
    if (priceNgn > 0) score += 15;
    if (description.trim().length >= 30) score += 10;
    if (titleDocType && (surveyPlanNo.trim() || bureauFileNo.trim())) score += 15;
    if (images.length >= 1) score += 10;
    if (images.length >= 3) score += 5;
    return Math.min(100, score);
  }, [title, address, state, priceNgn, description, titleDocType, surveyPlanNo, bureauFileNo, images]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const reader = new FileReader();
      const base64: string = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });
      const res = await apiFetch<{ fileUrl: string }>('/api/uploads', {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          dataBase64: base64,
        }),
      });
      setImages((prev) => [...prev, res.fileUrl]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setUploading(false);
    }
  };

  const handleLegalDocSelect = async (
    docType: LegalTitleDocType,
    e: React.ChangeEvent<HTMLInputElement>,
    replaceId?: string
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLegalDocError('');
    setLegalDocMsg('');

    const normalizedMime = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
    if (!(ALLOWED_LEGAL_DOC_MIME_TYPES as readonly string[]).includes(normalizedMime)) {
      setLegalDocError('Only PDF, JPG, and PNG files are accepted for legal title documents.');
      return;
    }
    if (file.size > MAX_LEGAL_DOC_SIZE_BYTES) {
      setLegalDocError('Document exceeds the 8MB maximum file size.');
      return;
    }

    setLegalUploadingDoc(docType);
    setLegalUploadProgress(20);
    try {
      const dataBase64: string = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onprogress = (ev) => {
          if (ev.lengthComputable) {
            setLegalUploadProgress(Math.min(70, Math.round((ev.loaded / ev.total) * 70)));
          }
        };
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Unable to read the selected document file.'));
        reader.readAsDataURL(file);
      });

      if (editId) {
        setLegalUploadProgress(85);
        const res = await apiFetch<{ uploaded: boolean; legalDocStatus: LegalDocStatus; document: PropertyLegalDocument }>(
          `/api/vendor/properties/${editId}/legal-docs`,
          {
            method: 'POST',
            body: JSON.stringify({
              docType,
              fileName: file.name,
              mimeType: normalizedMime,
              fileSize: file.size,
              dataBase64,
              replaceId: replaceId || '',
            }),
          }
        );
        setLegalUploadProgress(100);
        setLegalDocs((prev) => {
          const filtered = replaceId ? prev.filter((d) => d.id !== replaceId) : prev;
          return [res.document, ...filtered];
        });
        setLegalDocStatus(res.legalDocStatus);
        setLegalDocMsg(`${getLegalTitleCategoryLabel(docType)} uploaded privately. Status is not yet verified until manual review.`);
      } else {
        setLegalUploadProgress(100);
        setPendingLegalDocs((prev) => {
          const filtered = replaceId ? prev.filter((d) => d.tempId !== replaceId) : prev;
          return [
            {
              tempId: `tmp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
              docType,
              fileName: file.name,
              mimeType: normalizedMime,
              fileSize: file.size,
              dataBase64,
            },
            ...filtered,
          ];
        });
        if (legalDocStatus === 'not_submitted') {
          setLegalDocStatus('documents_uploaded');
        }
        setLegalDocMsg(`${getLegalTitleCategoryLabel(docType)} queued privately and will upload when you save or publish this property.`);
      }
    } catch (err) {
      setLegalDocError(err instanceof Error ? err.message : 'Unable to upload legal document.');
    } finally {
      setTimeout(() => {
        setLegalUploadingDoc(null);
        setLegalUploadProgress(0);
      }, 250);
    }
  };

  const handleDeleteLegalDoc = async (docId: string, isPending = false) => {
    setLegalDocError('');
    setLegalDocMsg('');
    if (isPending) {
      setPendingLegalDocs((prev) => {
        const next = prev.filter((d) => d.tempId !== docId);
        if (next.length === 0 && legalDocs.length === 0) {
          setLegalDocStatus('not_submitted');
        }
        return next;
      });
      setLegalDocMsg('Queued document removed.');
      return;
    }
    if (!editId) return;
    try {
      const res = await apiFetch<{ deleted: boolean; remainingCount: number }>(
        `/api/vendor/properties/${editId}/legal-docs/${docId}`,
        { method: 'DELETE' }
      );
      setLegalDocs((prev) => prev.filter((d) => d.id !== docId));
      if (res.remainingCount === 0 && pendingLegalDocs.length === 0) {
        setLegalDocStatus('not_submitted');
      }
      setLegalDocMsg('Document removed from private storage.');
    } catch (err) {
      setLegalDocError(err instanceof Error ? err.message : 'Unable to remove document.');
    }
  };

  const handleSubmitLegalDocsForReview = async () => {
    if (!editId) {
      setLegalDocMsg('Click "Save Draft" or "Publish Listing" to save your property and submit your queued legal documents for manual review.');
      return;
    }
    setSubmittingLegalDocs(true);
    setLegalDocError('');
    setLegalDocMsg('');
    try {
      const res = await apiFetch<{ submitted: boolean; legalDocStatus: LegalDocStatus }>(
        `/api/vendor/properties/${editId}/legal-docs/submit`,
        { method: 'POST' }
      );
      setLegalDocStatus(res.legalDocStatus);
      setLegalDocs((prev) => prev.map((d) => ({ ...d, status: res.legalDocStatus })));
      setLegalDocMsg('Legal title documents submitted and queued for manual review.');
    } catch (err) {
      setLegalDocError(err instanceof Error ? err.message : 'Unable to submit documents for review.');
    } finally {
      setSubmittingLegalDocs(false);
    }
  };

  const formatFileSize = (bytes?: number) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const totalLegalDocCount = legalDocs.length + pendingLegalDocs.length;
  const missingRequiredLegalDocs = REQUIRED_LEGAL_DOC_TYPES.filter(
    (reqType) => !legalDocs.some((d) => d.docType === reqType) && !pendingLegalDocs.some((d) => d.docType === reqType)
  );

  const groupedFeatures = useMemo(() => splitPropertyFeatures(features), [features]);

  const hasPreset = (name: string, featCat: FeatureCategory) =>
    features.some((f) => f.category === featCat && f.name.toLowerCase() === name.toLowerCase());

  const togglePresetFeature = (name: string, featCat: FeatureCategory) => {
    setFeatures((prev) => {
      const exists = prev.some((f) => f.category === featCat && f.name.toLowerCase() === name.toLowerCase());
      if (exists) {
        return prev.filter((f) => !(f.category === featCat && f.name.toLowerCase() === name.toLowerCase()));
      }
      return [
        ...prev,
        {
          id: `feat_preset_${featCat}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          name,
          category: featCat,
          isCustom: false,
        },
      ];
    });
  };

  const handleSaveCustomFeature = () => {
    const cleanName = customName.trim();
    const cleanDesc = customDescription.trim();
    if (!cleanName) {
      setFeatureError('Enter a name for the custom infrastructure or amenity.');
      return;
    }
    const duplicate = features.some(
      (f) =>
        f.id !== editingFeatureId &&
        f.category === customCategory &&
        f.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      setFeatureError('That item already exists in the selected category.');
      return;
    }

    setFeatureError('');
    if (editingFeatureId) {
      setFeatures((prev) =>
        prev.map((f) =>
          f.id === editingFeatureId
            ? { ...f, name: cleanName, category: customCategory, description: cleanDesc || undefined, isCustom: true }
            : f
        )
      );
      setEditingFeatureId(null);
    } else {
      setFeatures((prev) => [
        ...prev,
        {
          id: `feat_custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          name: cleanName,
          category: customCategory,
          description: cleanDesc || undefined,
          isCustom: true,
        },
      ]);
    }
    setCustomName('');
    setCustomDescription('');
  };

  const handleEditCustomFeature = (item: PropertyFeatureItem) => {
    setEditingFeatureId(item.id);
    setCustomCategory(item.category);
    setCustomName(item.name);
    setCustomDescription(item.description || '');
    setFeatureError('');
  };

  const handleRemoveFeature = (id: string) => {
    setFeatures((prev) => prev.filter((f) => f.id !== id));
    if (editingFeatureId === id) {
      setEditingFeatureId(null);
      setCustomName('');
      setCustomDescription('');
    }
  };

  const saveProperty = async (submitForReview: boolean) => {
    if (!title.trim() || title.trim().length < 5) {
      setError('Please provide a descriptive Property Title (at least 5 characters) in Step 1.');
      setStep(1);
      return;
    }
    if (!vendorProfile || !user) return;
    setSaving(true);
    setError('');
    setSuccessMsg('');

    const shortletPayload: ShortletDetails | null =
      purpose === 'shortlet'
        ? {
            ratePeriod:
              priceUnit === 'Per Week'
                ? 'week'
                : priceUnit === 'Per Month'
                ? 'month'
                : 'night',
            weeklyRateNgn: weeklyRateNgn ? Number(weeklyRateNgn) : undefined,
            monthlyRateNgn: monthlyRateNgn ? Number(monthlyRateNgn) : undefined,
            maxGuests: Math.max(1, Number(maxGuests) || 2),
            minStayNights: Math.max(1, Number(minStayNights) || 1),
            checkInTime: checkInTime.trim() || '2:00 PM',
            checkOutTime: checkOutTime.trim() || '12:00 PM',
            availableFrom: availableFrom.trim() || undefined,
            availableTo: availableTo.trim() || undefined,
            availabilityNote: availabilityNote.trim() || undefined,
          }
        : null;

    const payload = {
      title: title.trim(),
      purpose,
      category,
      subcategory,
      description,
      priceNgn: Number(priceNgn),
      priceUnit,
      shortletDetails: shortletPayload,
      address,
      buildingNumber: buildingNumber.trim(),
      corridor: corridor || city,
      lga,
      city,
      state,
      country: country.trim() || 'Nigeria',
      bedrooms: Number(bedrooms),
      bathrooms: Number(bathrooms),
      areaSqm: Number(areaSqm),
      garageBays: Number(garageBays),
      yearBuilt: Number(yearBuilt),
      smartIot,
      titleDocType,
      surveyPlanNo,
      bureauFileNo,
      amenities: features.map((f) => f.name),
      features,
      images,
      videoUrl,
      submitForReview,
    };

    try {
      let targetPropertyId = editId || '';
      if (editId) {
        await apiFetch(`/api/vendor/properties/${editId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        const created = await apiFetch<{ property: import('../../shared/types').PropertyListing }>('/api/vendor/properties', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        targetPropertyId = created.property.id;
      }

      if (targetPropertyId && pendingLegalDocs.length > 0) {
        for (const pdoc of pendingLegalDocs) {
          await apiFetch(`/api/vendor/properties/${targetPropertyId}/legal-docs`, {
            method: 'POST',
            body: JSON.stringify({
              docType: pdoc.docType,
              fileName: pdoc.fileName,
              mimeType: pdoc.mimeType,
              fileSize: pdoc.fileSize,
              dataBase64: pdoc.dataBase64,
            }),
          });
        }
        setPendingLegalDocs([]);
        if (submitForReview) {
          await apiFetch(`/api/vendor/properties/${targetPropertyId}/legal-docs/submit`, {
            method: 'POST',
          });
        }
      }

      setSuccessMsg(
        submitForReview
          ? 'Property submitted for marketplace review.'
          : 'Property draft saved to your account.'
      );
      setTimeout(() => navigate('/vendor/properties'), 600);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save property listing.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalShell title="Add Property Wizard">
      <div className="space-y-6">
        {/* Header & 9-Step Progress */}
        <div className="bg-white rounded-lg border border-[#DCE3F0] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">
                Canonical 9-Step Property Listing Engine · Step {step} of 9
              </span>
              <h1 className="font-display font-extrabold text-xl sm:text-2xl text-[#0B1B48]">
                {editId ? 'Update Property Asset' : 'Add Residential / Commercial / Land Asset'}
              </h1>
            </div>
            <span className="px-3 py-1 rounded-md bg-[#FEF9C3] text-[#0B1B48] text-xs font-bold tabular-nums">
              Health Score: {healthScore}%
            </span>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-9 gap-1.5">
            {WIZARD_STEPS.map((label, idx) => {
              const sNum = idx + 1;
              const active = step === sNum;
              const done = step > sNum;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => setStep(sNum)}
                  className={`p-2 rounded-md text-left border transition-colors ${
                    active
                      ? 'bg-[#0B1B48] text-white border-[#0B1B48]'
                      : done
                      ? 'bg-[#DCFCE7] text-[#15803D] border-[#16A34A]/30'
                      : 'bg-[#F4F6FA] text-[#5A6782] border-[#DCE3F0]'
                  }`}
                >
                  <div className="text-[10px] font-bold tabular-nums">0{sNum}</div>
                  <div className="text-[11px] font-semibold truncate">{label}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main 2-Column Workspace + Live Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white rounded-lg border border-[#DCE3F0] p-6 space-y-5">
            {step === 1 && (
              <div className="space-y-4">
                <h2 className="font-display font-bold text-lg text-[#0B1B48]">Step 1: Asset Classification & Title</h2>
                <div>
                  <label className="block text-xs font-bold mb-1">Property Identity Title *</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. 5-Bedroom Contemporary Detached Smart Villa with Infinity Pool"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold mb-1">Transaction / Rental Arrangement</label>
                    <select
                      value={purpose}
                      onChange={(e) => {
                        const nextPurpose = e.target.value as PropertyPurpose;
                        setPurpose(nextPurpose);
                        if (nextPurpose === 'shortlet') {
                          if (!['Per Night', 'Per Week', 'Per Month'].includes(priceUnit)) {
                            setPriceUnit('Per Night');
                          }
                          if (category === 'land_banking' || category === 'buy_build') {
                            setCategory('residential');
                          }
                        } else if (nextPurpose === 'rent' || nextPurpose === 'lease') {
                          if (['Per Night', 'Per Week', 'Per Month', 'Outright'].includes(priceUnit)) {
                            setPriceUnit('Per Year');
                          }
                        } else if (['Per Night', 'Per Week', 'Per Month'].includes(priceUnit)) {
                          setPriceUnit('Outright');
                        }
                      }}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                    >
                      <option value="buy">Buy Outright</option>
                      <option value="rent">Long-Term Rent</option>
                      <option value="shortlet">Shortlet Apartment</option>
                      <option value="lease">Commercial Lease</option>
                      <option value="land_banking">Land Banking</option>
                      <option value="buy_build">Buy & Build</option>
                      <option value="jv">Joint Venture (JV)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Asset Category</label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as PropertyCategory)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                    >
                      <option value="residential">Residential Buildings &amp; Apartments</option>
                      <option value="commercial">Commercial Plaza / Office</option>
                      <option value="land_banking">Land Banking Acreage</option>
                      <option value="buy_build">Buy & Build Serviced Plot</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Sub-Classification</label>
                  <input
                    type="text"
                    value={subcategory}
                    onChange={(e) => setSubcategory(e.target.value)}
                    placeholder="e.g. Detached Smart Villa, Grade-A Office Plaza, Corner Residential Plot"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Executive Property Overview</label>
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe architectural finish, neighborhood security, power infrastructure, and investment thesis..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display font-bold text-lg text-[#0B1B48]">Step 2: Property Location &amp; Address</h2>
                  <p className="text-xs text-[#5A6782] mt-0.5">
                    Provide clear, human-readable address details so buyers and guests can identify the neighbourhood accurately.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold mb-1">Country *</label>
                    <input
                      type="text"
                      list="trem-country-options"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      placeholder="Nigeria"
                      className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                    />
                    <datalist id="trem-country-options">
                      {COUNTRY_SUGGESTIONS.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">State / Region *</label>
                    <input
                      type="text"
                      value={state}
                      onChange={(e) => setState(e.target.value)}
                      placeholder="e.g. Lagos"
                      className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">City or Town *</label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Lagos"
                      className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold mb-1">Local Government Area (LGA)</label>
                    <input
                      type="text"
                      value={lga}
                      onChange={(e) => setLga(e.target.value)}
                      placeholder="e.g. Eti-Osa"
                      className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Estate / Neighbourhood</label>
                    <input
                      type="text"
                      value={corridor}
                      onChange={(e) => setCorridor(e.target.value)}
                      placeholder="e.g. Lekki Phase 1"
                      className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">House / Plot / Building Number</label>
                    <input
                      type="text"
                      value={buildingNumber}
                      onChange={(e) => setBuildingNumber(e.target.value)}
                      placeholder="e.g. Plot 14 / House 8B"
                      className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Street Address *</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="e.g. Admiralty Way Axis, Lekki Phase 1"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <h2 className="font-display font-bold text-lg text-[#0B1B48]">Step 3: Architectural & Plot Specifications</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold mb-1">Bedrooms / Suites</label>
                    <input type="number" min={0} value={bedrooms} onChange={(e) => setBedrooms(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Bathrooms</label>
                    <input type="number" min={0} value={bathrooms} onChange={(e) => setBathrooms(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Area Size (m²)</label>
                    <input type="number" min={0} value={areaSqm} onChange={(e) => setAreaSqm(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Garage / Parking Bays</label>
                    <input type="number" min={0} value={garageBays} onChange={(e) => setGarageBays(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Year Commissioned</label>
                    <input type="number" value={yearBuilt} onChange={(e) => setYearBuilt(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm tabular-nums" />
                  </div>
                  <div className="flex items-end">
                    <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] w-full text-xs font-bold cursor-pointer">
                      <input type="checkbox" checked={smartIot} onChange={(e) => setSmartIot(e.target.checked)} className="accent-[#0B1B48]" />
                      <span>Full IoT Smart Automation</span>
                    </label>
                  </div>
                </div>

                {purpose === 'shortlet' && (
                  <div className="pt-4 border-t border-[#DCE3F0] space-y-4">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">
                        Shortlet Stay Configuration
                      </span>
                      <h3 className="font-display font-bold text-base text-[#0B1B48]">
                        Guest Capacity, Stay Duration &amp; Check-In Hours
                      </h3>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs font-bold mb-1">Max Guests</label>
                        <input
                          type="number"
                          min={1}
                          value={maxGuests}
                          onChange={(e) => setMaxGuests(Math.max(1, Number(e.target.value)))}
                          className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Min Stay (Nights)</label>
                        <input
                          type="number"
                          min={1}
                          value={minStayNights}
                          onChange={(e) => setMinStayNights(Math.max(1, Number(e.target.value)))}
                          className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Check-In Time</label>
                        <input
                          type="text"
                          value={checkInTime}
                          onChange={(e) => setCheckInTime(e.target.value)}
                          placeholder="2:00 PM"
                          className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Check-Out Time</label>
                        <input
                          type="text"
                          value={checkOutTime}
                          onChange={(e) => setCheckOutTime(e.target.value)}
                          placeholder="12:00 PM"
                          className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-bold mb-1">Available From (Optional)</label>
                        <input
                          type="date"
                          value={availableFrom}
                          onChange={(e) => setAvailableFrom(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Available To (Optional)</label>
                        <input
                          type="date"
                          value={availableTo}
                          onChange={(e) => setAvailableTo(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1">Availability / House Note</label>
                        <input
                          type="text"
                          value={availabilityNote}
                          onChange={(e) => setAvailabilityNote(e.target.value)}
                          placeholder="e.g. Confirm calendar directly with host"
                          className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <h2 className="font-display font-bold text-lg text-[#0B1B48]">
                  {purpose === 'shortlet'
                    ? 'Step 4: Shortlet Stay Rates (Primary NGN)'
                    : 'Step 4: Property Valuation (Primary NGN)'}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold mb-1">
                      {purpose === 'shortlet' ? 'Primary Stay Rate (₦ NGN)' : 'Asking Price (₦ NGN)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={priceNgn}
                      onChange={(e) => setPriceNgn(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-base font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Pricing Unit</label>
                    <select value={priceUnit} onChange={(e) => setPriceUnit(e.target.value)} className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm">
                      {purpose === 'shortlet' ? (
                        <>
                          <option value="Per Night">Per Night</option>
                          <option value="Per Week">Per Week</option>
                          <option value="Per Month">Per Month</option>
                        </>
                      ) : (
                        <>
                          <option value="Outright">Outright Sale</option>
                          <option value="Per Year">Per Year (Lease / Rent)</option>
                          <option value="Per Acre">Per Acre</option>
                          <option value="Per Plot">Per Plot</option>
                        </>
                      )}
                    </select>
                  </div>
                </div>

                {purpose === 'shortlet' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold mb-1">Optional Weekly Rate (₦ NGN)</label>
                      <input
                        type="number"
                        min={0}
                        value={weeklyRateNgn}
                        onChange={(e) => setWeeklyRateNgn(e.target.value)}
                        placeholder="Leave blank if nightly only"
                        className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">Optional Monthly Rate (₦ NGN)</label>
                      <input
                        type="number"
                        min={0}
                        value={monthlyRateNgn}
                        onChange={(e) => setMonthlyRateNgn(e.target.value)}
                        placeholder="Leave blank if not offered"
                        className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm tabular-nums"
                      />
                    </div>
                  </div>
                )}

                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#5A6782]">
                    Public Listing Display Preview
                  </div>
                  <PriceDisplay
                    amountNgn={Number(priceNgn) || 0}
                    suffix={priceUnit && priceUnit !== 'Outright' ? ` / ${priceUnit}` : ''}
                    className="font-display font-extrabold text-xl text-[#0B1B48]"
                    usdClassName="text-xs font-semibold text-[#1B3688] mt-0.5 tabular-nums"
                  />
                  <p className="text-xs text-[#5A6782]">
                    NGN (₦) is the primary settlement price. An indicative USD reference is shown for cross-border buyers when an exchange rate is configured.
                  </p>
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="space-y-6">
                <div>
                  <h2 className="font-display font-bold text-lg text-[#0B1B48]">Step 5: Legal Title Deeds &amp; Documentation, Infrastructure &amp; Amenities</h2>
                  <p className="text-xs text-[#5A6782] mt-0.5">
                    Upload supporting property legal title documents privately, then select preset infrastructure and amenities or add custom items.
                  </p>
                </div>

                {/* Primary Title Reference Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold mb-1">Primary Title Document Type</label>
                    <select value={titleDocType} onChange={(e) => setTitleDocType(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-xs">
                      {LEGAL_TITLE_DOC_CATEGORIES.map((cat) => (
                        <option key={cat.value} value={cat.label}>{cat.label}</option>
                      ))}
                      {purpose === 'shortlet' && (
                        <>
                          <option value="Property Ownership / Landlord Mandate">Property Ownership / Landlord Mandate</option>
                          <option value="Sublease / Shortlet Authorization">Sublease / Shortlet Authorization</option>
                        </>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Survey Plan Number</label>
                    <input type="text" value={surveyPlanNo} onChange={(e) => setSurveyPlanNo(e.target.value)} placeholder="e.g. OG/SURV/0912/2020" className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Land Bureau File No</label>
                    <input type="text" value={bureauFileNo} onChange={(e) => setBureauFileNo(e.target.value)} placeholder="e.g. LND/2024/LK-40912" className="w-full px-3 py-2 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-xs font-mono" />
                  </div>
                </div>

                {/* Private Legal Title Deeds & Documentation Uploader */}
                <div className="rounded-lg border border-[#DCE3F0] bg-[#F4F6FA] p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#0B1B48]">
                        <Lock className="w-4 h-4 text-[#1B3688]" />
                        <span>Legal Title Deeds &amp; Documentation (Private Upload)</span>
                      </div>
                      <p className="text-[11px] text-[#5A6782] max-w-2xl">
                        Files are stored privately for review only and never appear in public property photos. Upload whichever title documents apply to this property (PDF, JPG, or PNG, max 8MB each). Uploaded documents are <strong>never auto-approved</strong>.
                      </p>
                      <p className="text-[11px] text-[#1B3688] font-medium">
                        Note: Property Legal Documentation review is separate from Verified Agent company verification.
                      </p>
                    </div>
                    <span className={`px-2.5 py-1 rounded text-[10px] font-bold uppercase ${getLegalDocStatusMeta(legalDocStatus).badgeClass}`}>
                      {getLegalDocStatusMeta(legalDocStatus).label}
                    </span>
                  </div>

                  {legalDocNote && (
                    <div className="p-3 rounded-md bg-white border border-[#DCE3F0] text-xs text-[#334155]">
                      <strong className="text-[#0B1B48]">Reviewer Note:</strong> {legalDocNote}
                    </div>
                  )}

                  {legalUploadingDoc && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-[#1B3688]">
                        <span>Uploading {getLegalTitleCategoryLabel(legalUploadingDoc)}...</span>
                        <span className="tabular-nums">{legalUploadProgress}%</span>
                      </div>
                      <div className="h-1.5 rounded bg-[#DCE3F0] overflow-hidden">
                        <div className="h-full bg-[#1B3688] transition-all" style={{ width: `${legalUploadProgress}%` }} />
                      </div>
                    </div>
                  )}

                  {legalDocError && (
                    <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                      {legalDocError}
                    </div>
                  )}
                  {legalDocMsg && (
                    <div className="p-2.5 rounded-md bg-[#DCFCE7] border border-[#BBF7D0] text-xs font-semibold text-[#15803D]">
                      {legalDocMsg}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {LEGAL_TITLE_DOC_CATEGORIES.map((cat) => {
                      const uploadedMatch = legalDocs.find((d) => d.docType === cat.value);
                      const pendingMatch = pendingLegalDocs.find((d) => d.docType === cat.value);
                      const hasDoc = Boolean(uploadedMatch || pendingMatch);
                      const isRequired = REQUIRED_LEGAL_DOC_TYPES.includes(cat.value);

                      return (
                        <div
                          key={cat.value}
                          className={`p-3.5 rounded-md border bg-white space-y-2.5 ${
                            hasDoc ? 'border-[#1B3688]/40' : 'border-[#DCE3F0]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <FileText className="w-3.5 h-3.5 text-[#1B3688] shrink-0" />
                                <span className="text-xs font-bold text-[#0B1B48]">{cat.label}</span>
                                {isRequired ? (
                                  <span className="text-[10px] font-bold text-red-600 uppercase">Required</span>
                                ) : (
                                  <span className="text-[10px] text-[#5A6782]">Optional</span>
                                )}
                              </div>
                              <p className="text-[11px] text-[#5A6782] mt-0.5 leading-snug">{cat.description}</p>
                            </div>
                          </div>

                          {uploadedMatch && (
                            <div className="p-2 rounded bg-[#F4F6FA] border border-[#DCE3F0] space-y-2">
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-semibold text-[#0B1B48] truncate" title={uploadedMatch.fileName}>
                                  {uploadedMatch.fileName}
                                </span>
                                <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${getLegalDocStatusMeta(uploadedMatch.status).badgeClass}`}>
                                  {getLegalDocStatusMeta(uploadedMatch.status).label}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                {uploadedMatch.fileSize ? (
                                  <span className="text-[#5A6782]">{formatFileSize(uploadedMatch.fileSize)}</span>
                                ) : null}
                                {uploadedMatch.fileUrl && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewDoc({
                                        title: cat.label,
                                        fileName: uploadedMatch.fileName,
                                        mimeType: uploadedMatch.mimeType,
                                        url: uploadedMatch.fileUrl!,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 font-bold text-[#1B3688] hover:underline"
                                  >
                                    <Eye className="w-3 h-3" /> Preview
                                  </button>
                                )}
                                <label className="inline-flex items-center gap-1 font-bold text-[#0B1B48] hover:underline cursor-pointer">
                                  <RefreshCw className="w-3 h-3" /> Replace
                                  <input
                                    type="file"
                                    accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                                    onChange={(e) => handleLegalDocSelect(cat.value, e, uploadedMatch.id)}
                                    className="hidden"
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLegalDoc(uploadedMatch.id, false)}
                                  className="inline-flex items-center gap-1 font-bold text-red-600 hover:underline ml-auto"
                                >
                                  <Trash2 className="w-3 h-3" /> Remove
                                </button>
                              </div>
                            </div>
                          )}

                          {!uploadedMatch && pendingMatch && (
                            <div className="p-2 rounded bg-[#FEF9C3]/50 border border-[#E8C547] space-y-2">
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-semibold text-[#0B1B48] truncate" title={pendingMatch.fileName}>
                                  {pendingMatch.fileName}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-white text-[#854D0E] border border-[#E8C547] text-[9px] font-bold uppercase shrink-0">
                                  Queued
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                <span className="text-[#5A6782]">{formatFileSize(pendingMatch.fileSize)}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewDoc({
                                      title: cat.label,
                                      fileName: pendingMatch.fileName,
                                      mimeType: pendingMatch.mimeType,
                                      url: pendingMatch.dataBase64,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 font-bold text-[#1B3688] hover:underline"
                                >
                                  <Eye className="w-3 h-3" /> Preview
                                </button>
                                <label className="inline-flex items-center gap-1 font-bold text-[#0B1B48] hover:underline cursor-pointer">
                                  <RefreshCw className="w-3 h-3" /> Replace
                                  <input
                                    type="file"
                                    accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                                    onChange={(e) => handleLegalDocSelect(cat.value, e, pendingMatch.tempId)}
                                    className="hidden"
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLegalDoc(pendingMatch.tempId, true)}
                                  className="inline-flex items-center gap-1 font-bold text-red-600 hover:underline ml-auto"
                                >
                                  <Trash2 className="w-3 h-3" /> Remove
                                </button>
                              </div>
                            </div>
                          )}

                          {!hasDoc && (
                            <label className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-md border border-dashed border-[#1B3688]/40 bg-[#F4F6FA] hover:bg-[#EEF2FA] text-[11px] font-bold text-[#1B3688] cursor-pointer">
                              <UploadCloud className="w-3.5 h-3.5" />
                              <span>Upload PDF, JPG, or PNG (max 8MB)</span>
                              <input
                                type="file"
                                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                                onChange={(e) => handleLegalDocSelect(cat.value, e)}
                                className="hidden"
                              />
                            </label>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#DCE3F0]">
                    <div className="text-[11px] text-[#5A6782]">
                      {totalLegalDocCount} document{totalLegalDocCount === 1 ? '' : 's'} attached privately
                      {missingRequiredLegalDocs.length > 0
                        ? ` · Missing required: ${missingRequiredLegalDocs.map((t) => getLegalTitleCategoryLabel(t)).join(', ')}`
                        : ''}
                    </div>
                    {editId && legalDocs.length > 0 && legalDocStatus !== 'approved' && legalDocStatus !== 'awaiting_review' && legalDocStatus !== 'under_review' && (
                      <button
                        type="button"
                        disabled={submittingLegalDocs}
                        onClick={handleSubmitLegalDocsForReview}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold disabled:opacity-60"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{submittingLegalDocs ? 'Submitting...' : 'Submit Documents for Review'}</span>
                      </button>
                    )}
                    {!editId && pendingLegalDocs.length > 0 && (
                      <span className="text-[11px] font-semibold text-[#1B3688]">
                        Queued documents upload automatically when you save draft or publish.
                      </span>
                    )}
                  </div>
                </div>

                {/* Preset Group 1: Core Infrastructure */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#1B3688]">
                      Core Infrastructure & Utilities ({groupedFeatures.infrastructure.length} selected)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {CORE_INFRASTRUCTURE_PRESETS.map((item) => (
                      <label key={item} className="flex items-center gap-2 p-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-xs cursor-pointer hover:border-[#1B3688]/40">
                        <input
                          type="checkbox"
                          checked={hasPreset(item, 'infrastructure')}
                          onChange={() => togglePresetFeature(item, 'infrastructure')}
                          className="accent-[#0B1B48]"
                        />
                        <span>{item}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Preset Group 2: Property & Lifestyle Amenities */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#1B3688]">
                      Property & Lifestyle Amenities ({groupedFeatures.amenities.length} selected)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {PROPERTY_AMENITY_PRESETS.map((item) => (
                      <label key={item} className="flex items-center gap-2 p-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-xs cursor-pointer hover:border-[#1B3688]/40">
                        <input
                          type="checkbox"
                          checked={hasPreset(item, 'amenity')}
                          onChange={() => togglePresetFeature(item, 'amenity')}
                          className="accent-[#0B1B48]"
                        />
                        <span>{item}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {purpose === 'shortlet' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#1B3688]">
                        Shortlet &amp; Guest Amenities
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {SHORTLET_AMENITY_PRESETS.map((item) => (
                        <label key={item} className="flex items-center gap-2 p-2.5 rounded-md bg-[#FEF9C3]/40 border border-[#E8C547]/60 text-xs cursor-pointer hover:border-[#0B1B48]">
                          <input
                            type="checkbox"
                            checked={hasPreset(item, 'amenity')}
                            onChange={() => togglePresetFeature(item, 'amenity')}
                            className="accent-[#0B1B48]"
                          />
                          <span>{item}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {/* Custom Infrastructure or Amenity Builder */}
                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] space-y-3">
                  <div>
                    <h3 className="font-display font-bold text-sm text-[#0B1B48]">
                      {editingFeatureId ? 'Edit Custom Feature' : 'Add custom infrastructure or amenity'}
                    </h3>
                    <p className="text-[11px] text-[#5A6782]">
                      Add estate-specific utilities, engineering specs, or lifestyle amenities not listed above.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-bold mb-1">Category</label>
                      <select
                        value={customCategory}
                        onChange={(e) => setCustomCategory(e.target.value as FeatureCategory)}
                        className="w-full px-3 py-2 rounded-md bg-white border border-[#DCE3F0] text-xs font-semibold"
                      >
                        <option value="infrastructure">Infrastructure</option>
                        <option value="amenity">Amenity</option>
                      </select>
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-bold mb-1">Feature Name *</label>
                      <input
                        type="text"
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                        placeholder="e.g. Dual 25kVA Gas Generator"
                        className="w-full px-3 py-2 rounded-md bg-white border border-[#DCE3F0] text-xs"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <label className="block text-[11px] font-bold mb-1">Short Description (Optional)</label>
                      <input
                        type="text"
                        value={customDescription}
                        onChange={(e) => setCustomDescription(e.target.value)}
                        placeholder="e.g. Synchronized ATS backup grid"
                        className="w-full px-3 py-2 rounded-md bg-white border border-[#DCE3F0] text-xs"
                      />
                    </div>
                  </div>

                  {featureError && <p className="text-xs font-semibold text-red-600">{featureError}</p>}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveCustomFeature}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{editingFeatureId ? 'Update Item' : 'Add Custom Item'}</span>
                    </button>
                    {editingFeatureId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingFeatureId(null);
                          setCustomName('');
                          setCustomDescription('');
                          setFeatureError('');
                        }}
                        className="px-3 py-2 rounded-md bg-white border border-[#DCE3F0] text-xs font-semibold text-[#5A6782]"
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>

                  {features.filter((f) => f.isCustom || (!CORE_INFRASTRUCTURE_PRESETS.includes(f.name) && !PROPERTY_AMENITY_PRESETS.includes(f.name) && !SHORTLET_AMENITY_PRESETS.includes(f.name))).length > 0 && (
                    <div className="pt-3 border-t border-[#DCE3F0] space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#5A6782]">
                        Added Custom Items
                      </div>
                      <div className="space-y-1.5">
                        {features
                          .filter(
                            (f) =>
                              f.isCustom ||
                              (!CORE_INFRASTRUCTURE_PRESETS.includes(f.name) &&
                                !PROPERTY_AMENITY_PRESETS.includes(f.name) &&
                                !SHORTLET_AMENITY_PRESETS.includes(f.name))
                          )
                          .map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-3 p-2.5 rounded-md bg-white border border-[#DCE3F0] text-xs"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 rounded bg-[#EEF2FA] text-[#1B3688] text-[10px] font-bold uppercase">
                                    {item.category}
                                  </span>
                                  <span className="font-bold text-[#0B1B48]">{item.name}</span>
                                </div>
                                {item.description && (
                                  <p className="text-[11px] text-[#5A6782] mt-0.5">{item.description}</p>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleEditCustomFeature(item)}
                                  className="p-1.5 rounded hover:bg-[#EEF2FA] text-[#1B3688]"
                                  title="Edit item"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveFeature(item.id)}
                                  className="p-1.5 rounded hover:bg-red-50 text-red-600"
                                  title="Remove item"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {step === 6 && (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display font-bold text-lg text-[#0B1B48]">Step 6: Upload Property Photos & Video Walkthrough</h2>
                  <p className="text-xs text-[#5A6782] mt-1">Upload high-resolution photos from your device (PNG/JPG/WEBP up to 5MB) or select from verified architectural presets.</p>
                </div>

                <label className="flex flex-col items-center justify-center p-6 rounded-lg border-2 border-dashed border-[#1B3688]/40 bg-[#F4F6FA] cursor-pointer hover:bg-[#EEF2FA]">
                  <UploadCloud className="w-8 h-8 text-[#1B3688] mb-2" />
                  <span className="font-display font-bold text-sm text-[#0B1B48]">
                    {uploading ? 'Uploading image securely...' : 'Click to Upload Property Photo'}
                  </span>
                  <span className="text-xs text-[#5A6782] mt-1">Supports PNG, JPG, WEBP up to 5MB</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFileUpload} className="hidden" />
                </label>

                <div>
                  <span className="block text-xs font-bold text-[#0B1B48] mb-2">Uploaded Gallery ({images.length} Photos)</span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {images.map((img, i) => (
                      <div key={img + i} className="relative rounded-md overflow-hidden border border-[#DCE3F0] aspect-[16/10] group">
                        <SafeImage src={img} alt={`Property media ${i + 1}`} className="w-full h-full object-cover" />
                        {i === 0 && (
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#E8C547] text-[#0B1B48] text-[10px] font-bold">
                            Cover
                          </span>
                        )}
                        <div className="absolute bottom-2 right-2 flex gap-1">
                          {i !== 0 && (
                            <button
                              type="button"
                              onClick={() => setImages([img, ...images.filter((_, idx) => idx !== i)])}
                              className="px-2 py-1 rounded bg-[#0B1B48] text-white text-[10px] font-bold"
                            >
                              Set Cover
                            </button>
                          )}
                          {images.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setImages(images.filter((_, idx) => idx !== i))}
                              className="p-1 rounded bg-red-600 text-white"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-bold text-[#5A6782] mb-2">Or Add Verified TREMP Sample Media</span>
                  <div className="flex flex-wrap gap-2">
                    {CURATED_GALLERY_ASSETS.map((asset, idx) => (
                      <button
                        key={asset}
                        type="button"
                        onClick={() => !images.includes(asset) && setImages([...images, asset])}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEF2FA] text-[#1B3688] text-xs font-semibold hover:bg-[#DCE3F0]"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>Preset {idx + 1}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">4K Walkthrough Video URL (YouTube / Vimeo / Matterport)</label>
                  <input
                    type="url"
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://vimeo.com/..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
              </div>
            )}

            {step === 7 && (
              <div className="space-y-4">
                <h2 className="font-display font-bold text-lg text-[#0B1B48]">Step 7: Vendor Contact & Lead Routing</h2>
                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] space-y-2 text-xs">
                  <div className="font-bold text-[#0B1B48]">Assigned Representative: {vendorProfile?.representativeName || `${user?.firstName} ${user?.lastName}`}</div>
                  <div className="text-[#5A6782]">Business Entity: {vendorProfile?.businessName}</div>
                  <div className="text-[#5A6782]">WhatsApp & Inspection Phone: {user?.phone}</div>
                  <div className="text-[#5A6782]">Official Email: {user?.email}</div>
                </div>
                <p className="text-xs text-[#5A6782]">
                  All formal buyer inquiries and Live Video / In-Person inspection requests from this asset route directly to your Leads & Inquiries workspace.
                </p>
              </div>
            )}

            {step === 8 && (
              <div className="space-y-4">
                <h2 className="font-display font-bold text-lg text-[#0B1B48]">Step 8: Marketplace Preview & Readiness Audit</h2>
                <div className="p-5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] space-y-3">
                  <div className="text-xs font-bold text-[#1B3688] uppercase">
                    {category.replace('_', ' ')} · {purpose === 'shortlet' ? 'Shortlet Apartment' : purpose === 'rent' ? 'Long-Term Rent' : titleDocType}
                  </div>
                  <div className="font-display font-extrabold text-xl text-[#0B1B48]">{title || 'Untitled Property Asset'}</div>
                  <div className="text-xs text-[#5A6782]">
                    {[buildingNumber, address || 'Address pending', corridor, city, state, country].filter(Boolean).join(' · ')}
                  </div>
                  <PriceDisplay
                    amountNgn={priceNgn}
                    suffix={priceUnit && priceUnit !== 'Outright' ? ` / ${priceUnit}` : ''}
                    className="font-display font-extrabold text-2xl text-[#0B1B48]"
                    usdClassName="text-xs font-medium text-[#5A6782] mt-0.5 tabular-nums"
                  />
                  {purpose === 'shortlet' && (
                    <div className="text-xs font-semibold text-[#0B1B48] bg-[#FEF9C3] border border-[#E8C547] rounded px-3 py-2">
                      Shortlet Terms: Up to {maxGuests} Guests · Min {minStayNights} {minStayNights === 1 ? 'Night' : 'Nights'} · Check-In {checkInTime} / Check-Out {checkOutTime}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 text-xs pt-2 border-t border-[#DCE3F0]">
                    <span className="font-semibold text-[#0B1B48]">Legal Documentation Status:</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${getLegalDocStatusMeta(legalDocStatus).badgeClass}`}>
                      {getLegalDocStatusMeta(legalDocStatus).label}
                    </span>
                    <span className="text-[#5A6782]">({totalLegalDocCount} private file{totalLegalDocCount === 1 ? '' : 's'})</span>
                  </div>
                  {(groupedFeatures.infrastructure.length > 0 || groupedFeatures.amenities.length > 0) && (
                    <div className="pt-3 border-t border-[#DCE3F0] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#1B3688] mb-1">
                          Infrastructure ({groupedFeatures.infrastructure.length})
                        </div>
                        <ul className="space-y-1 text-[#334155]">
                          {groupedFeatures.infrastructure.map((item) => (
                            <li key={item.id}>
                              • <span className="font-semibold">{item.name}</span>
                              {item.description ? <span className="text-[#5A6782]"> — {item.description}</span> : null}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#1B3688] mb-1">
                          Amenities ({groupedFeatures.amenities.length})
                        </div>
                        <ul className="space-y-1 text-[#334155]">
                          {groupedFeatures.amenities.map((item) => (
                            <li key={item.id}>
                              • <span className="font-semibold">{item.name}</span>
                              {item.description ? <span className="text-[#5A6782]"> — {item.description}</span> : null}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </div>
                <div className="space-y-2 text-xs">
                  {[
                    { ok: title.trim().length >= 5, label: 'Property Title & Classification' },
                    { ok: address.trim().length >= 5 && Boolean(city) && Boolean(state) && Boolean(country), label: 'Street Address, City, State & Country Details' },
                    { ok: priceNgn > 0, label: 'Listing Valuation (Primary NGN)' },
                    { ok: totalLegalDocCount > 0 || Boolean(surveyPlanNo || bureauFileNo), label: 'Title Reference or Private Legal Document Uploaded' },
                    { ok: images.length >= 1, label: 'High-Definition Property Media Uploaded' },
                  ].map((chk) => (
                    <div key={chk.label} className="flex items-center gap-2">
                      <CheckCircle2 className={`w-4 h-4 ${chk.ok ? 'text-[#16A34A]' : 'text-slate-300'}`} />
                      <span className={chk.ok ? 'text-[#0B1B48] font-semibold' : 'text-[#5A6782]'}>{chk.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {step === 9 && (
              <div className="space-y-4">
                <h2 className="font-display font-bold text-lg text-[#0B1B48]">Step 9: Publish Listing</h2>
                <div className="p-4 rounded-md bg-[#EEF2FA] border border-[#1B3688]/20 space-y-2 text-xs">
                  <div className="font-bold text-[#0B1B48] flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#1B3688]" />
                    <span>Workspace Readiness Summary</span>
                  </div>
                  <p className="text-[#334155]">
                    Entity: <strong className="uppercase">{vendorProfile?.entityType || 'agency'}</strong> ·
                    Plan: <strong className="uppercase">{subscription ? subscription.planCode : 'standard'}</strong>
                  </p>
                  <p className="text-[#5A6782]">
                    Save as Draft at any time. Submitting for publication requires an active subscription plan and approved KYC verification.
                  </p>
                </div>
              </div>
            )}

            {error && <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs font-bold text-red-700">{error}</div>}
            {successMsg && <div className="p-3 rounded-md bg-[#DCFCE7] text-xs font-bold text-[#15803D]">{successMsg}</div>}

            {/* Navigation Footer */}
            <div className="pt-5 border-t border-[#DCE3F0] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md bg-[#EEF2FA] text-[#0B1B48] text-xs font-bold disabled:opacity-40"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveProperty(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md bg-white border border-[#DCE3F0] text-[#0B1B48] text-xs font-bold hover:bg-[#F4F6FA]"
                >
                  <Save className="w-4 h-4" />
                  <span>Save Draft</span>
                </button>

                {step < 9 ? (
                  <button
                    type="button"
                    onClick={() => setStep((s) => Math.min(9, s + 1))}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-md bg-[#E8C547] hover:bg-[#D9B330] text-[#0B1B48] text-xs font-bold"
                  >
                    <span>Continue to Step {step + 1}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveProperty(true)}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold"
                  >
                    <span>{saving ? 'Publishing...' : 'Publish Listing'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right Live Preview Sidebar */}
          <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-20">
            <div className="bg-white rounded-lg border border-[#DCE3F0] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#DCE3F0] flex items-center justify-between text-xs font-bold">
                <span>LIVE MARKETPLACE PREVIEW</span>
                <span className="px-2 py-0.5 rounded bg-[#EEF2FA] text-[#1B3688]">Buyer View</span>
              </div>
              <div className="aspect-[16/10] bg-[#0B1B48]">
                <SafeImage src={images[0]} alt={title || 'Preview'} className="w-full h-full object-cover" />
              </div>
              <div className="p-4 space-y-2">
                <div className="text-[11px] font-bold uppercase text-[#1B3688]">
                  {category.replace('_', ' ')}{purpose === 'shortlet' ? ' · Shortlet' : purpose === 'rent' ? ' · Long-Term Rent' : ''} · {city}, {state}{country && country !== 'Nigeria' ? `, ${country}` : ''}
                </div>
                <div className="font-display font-bold text-sm text-[#0B1B48] line-clamp-2">
                  {title || 'Your Property Title Appears Here'}
                </div>
                <PriceDisplay
                  amountNgn={priceNgn}
                  suffix={priceUnit && priceUnit !== 'Outright' ? ` / ${priceUnit}` : ''}
                  className="font-display font-extrabold text-lg text-[#0B1B48]"
                  usdClassName="text-[11px] font-medium text-[#5A6782] tabular-nums"
                />
                {purpose === 'shortlet' && (
                  <div className="text-[11px] font-semibold text-[#0B1B48] tabular-nums">
                    Up to {maxGuests} Guests · Min {minStayNights} {minStayNights === 1 ? 'Night' : 'Nights'}
                  </div>
                )}
                <div className="pt-2 border-t border-[#DCE3F0] flex items-center justify-between text-[11px] text-[#5A6782]">
                  <span>{groupedFeatures.infrastructure.length} Infrastructure</span>
                  <span>{groupedFeatures.amenities.length} Amenities</span>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-sm text-[#0B1B48]">Listing Health Score</span>
                <span className="font-display font-extrabold text-lg text-[#16A34A] tabular-nums">{healthScore}%</span>
              </div>
              <div className="h-2 rounded-sm bg-[#EEF2FA] overflow-hidden">
                <div className="h-full bg-[#E8C547] transition-all" style={{ width: `${healthScore}%` }} />
              </div>
              <p className="text-xs text-[#5A6782]">
                Complete survey reference, 3+ photos, and full overview to achieve Tier-1 Institutional Grade.
              </p>
              <Link to="/vendor/properties" className="block text-xs font-bold text-[#1B3688] hover:underline">
                Return to Inventory →
              </Link>
            </div>
          </aside>
        </div>
      </div>

      {/* Private Document Preview Modal (no window.open) */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 bg-[#071336]/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewDoc.title}`}
        >
          <div className="bg-white rounded-lg border border-[#DCE3F0] w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DCE3F0] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase text-[#1B3688]">{previewDoc.title} · Private Preview</div>
                <div className="text-sm font-bold text-[#0B1B48] truncate">{previewDoc.fileName}</div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="p-1.5 rounded-md hover:bg-[#F4F6FA] text-[#5A6782]"
                aria-label="Close document preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-[#F4F6FA] p-4 flex items-center justify-center min-h-[320px]">
              {previewDoc.mimeType === 'application/pdf' || previewDoc.url.startsWith('data:application/pdf') ? (
                <iframe
                  src={previewDoc.url}
                  title={previewDoc.fileName}
                  className="w-full h-[65vh] rounded border border-[#DCE3F0] bg-white"
                />
              ) : (
                <img
                  src={previewDoc.url}
                  alt={previewDoc.fileName}
                  className="max-w-full max-h-[65vh] object-contain rounded border border-[#DCE3F0] bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
