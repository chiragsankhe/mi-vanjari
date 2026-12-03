import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge, EmptyState, Icon, PageLoader, Spinner } from '../../components/ui';
import { WeddingStory } from '../../components/stories/WeddingStory';
import { del, errorMessage, get, put, upload } from '../../lib/api';

const STATUS = {
  AWAITING_CONSENT: ['gold', 'Private · waiting for both of you to agree'],
  PENDING_REVIEW: ['blue', 'Private · with the admins for review'],
  PUBLISHED: ['green', 'Published'],
  REJECTED: ['red', 'Not approved · edit and ask again'],
  UNPUBLISHED: ['gray', 'Taken down'],
};
const KINDS = [
  ['COUPLE', 'Couple photo'],
  ['WEDDING', 'Wedding photo'],
  ['OTHER', 'Celebration'],
];

/** The couple's private side of the Wedding Story: preview, separate consent, edit text, optional photos. */
export default function MyStory() {
  const qc = useQueryClient();
  const { data: s, isLoading, isError, error } = useQuery({ queryKey: ['story', 'mine'], queryFn: () => get('/stories/mine'), retry: false });
  const [body, setBody] = useState(null);
  const [date, setDate] = useState(null);
  const [kind, setKind] = useState('COUPLE');
  const fileRef = useRef(null);

  const refresh = (data) => {
    qc.setQueryData(['story', 'mine'], data);
    qc.invalidateQueries({ queryKey: ['match'] });
    qc.invalidateQueries({ queryKey: ['stories'] });
  };
  const fail = (e) => toast.error(errorMessage(e));
  const consent = useMutation({ mutationFn: (grant) => put('/stories/mine/consent', { grant }), onSuccess: (d) => { refresh(d); toast.success('Saved'); }, onError: fail });
  const save = useMutation({
    mutationFn: () => put('/stories/mine', { body: (body ?? s.body ?? '').trim(), weddingDate: date ?? (s.weddingDate ? s.weddingDate.slice(0, 10) : '') }),
    onSuccess: (d) => { refresh(d); setBody(null); setDate(null); toast.success('Story saved. Your partner will be asked to review the changes.'); },
    onError: fail,
  });
  const addPhotos = useMutation({
    mutationFn: (files) => upload('/stories/mine/photos', files, 'photos', { kind }),
    onSuccess: (d) => { refresh(d); toast.success('Photo added'); },
    onError: fail,
  });
  const removePhoto = useMutation({ mutationFn: (id) => del(`/stories/mine/photos/${id}`), onSuccess: refresh, onError: fail });

  if (isLoading) return <PageLoader />;
  if (isError)
    return (
      <div className="container-page py-12">
        <EmptyState icon="heart" title="No Wedding Story yet" action={<Link to="/me" className="btn btn-primary">Back to my profile</Link>}>
          {errorMessage(error)}
        </EmptyState>
      </div>
    );

  const [tone, label] = STATUS[s.status] || STATUS.AWAITING_CONSENT;
  const mine = s.consent.mine;
  const dirty = (body !== null && body !== (s.body || '')) || (date !== null && date !== (s.weddingDate ? s.weddingDate.slice(0, 10) : ''));

  return (
    <div className="bg-[#fbf7f1] pb-14">
      <div className="container-page max-w-4xl py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-serif text-2xl font-semibold sm:text-3xl">Your Wedding Story ❤️</h1>
            <p className="mt-1 text-sm text-muted">Created automatically when you both confirmed your match. Only you two can see it until you both agree and an admin approves it.</p>
          </div>
          <Badge tone={tone}>{label}</Badge>
        </div>
        {s.adminNote && (
          <p className="mt-4 rounded-lg border border-primary/20 bg-primary-soft px-4 py-3 text-sm">
            <b>Note from the admins:</b> {s.adminNote}
          </p>
        )}
      </div>

      <WeddingStory story={s} preview />

      <div className="container-page mt-8 grid max-w-4xl gap-5 md:grid-cols-2">
        {/* Consent — separate from the match and from admin approval */}
        <section className="card p-5 md:col-span-2">
          <h2 className="mb-1 flex items-center gap-2 font-serif text-lg font-semibold">
            <Icon name="shield" size={18} className="text-primary" /> Public display — your decision
          </h2>
          <p className="text-sm leading-relaxed text-muted">{s.consent.text}</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-line p-3 text-sm">
              <small className="text-muted">You</small>
              <div className="mt-1 font-semibold">{{ GRANTED: '✅ You agreed', DECLINED: '🚫 You chose not to publish', REVOKED: '↩ You withdrew', PENDING: '⏳ Not decided yet' }[mine]}</div>
            </div>
            <div className="rounded-lg border border-line p-3 text-sm">
              <small className="text-muted">{s.partnerFirstName}</small>
              <div className="mt-1 font-semibold">{{ GRANTED: '✅ Agreed', DECLINED: '🚫 Chose not to publish', REVOKED: '↩ Withdrew', PENDING: '⏳ Not decided yet' }[s.consent.partner]}</div>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {mine !== 'GRANTED' ? (
              <button className="btn btn-primary" disabled={consent.isPending} onClick={() => consent.mutate(true)}>
                {consent.isPending && <Spinner size={16} />} I agree to share our story publicly
              </button>
            ) : (
              <button className="btn btn-outline" disabled={consent.isPending} onClick={() => consent.mutate(false)}>
                Withdraw my consent
              </button>
            )}
            {mine === 'PENDING' && (
              <button className="btn btn-ghost" disabled={consent.isPending} onClick={() => consent.mutate(false)}>
                Keep it private
              </button>
            )}
          </div>
          <p className="mt-3 text-xs text-muted">The story goes to the admins only after both of you agree, and is shown only after they approve it. Withdrawing takes it down immediately. Your matrimony profile stays hidden from matchmaking either way.</p>
        </section>

        {/* Edit text */}
        <section className="card p-5">
          <h2 className="mb-3 font-serif text-lg font-semibold">Your words</h2>
          <label className="field-label" htmlFor="story-body">How did you meet? (optional)</label>
          <textarea id="story-body" className="field min-h-36" maxLength={3000} value={body ?? s.body ?? ''} onChange={(e) => setBody(e.target.value)} placeholder="A few lines about your journey…" />
          <label className="field-label mt-3" htmlFor="story-date">Wedding date (optional)</label>
          <input id="story-date" type="date" className="field" value={date ?? (s.weddingDate ? s.weddingDate.slice(0, 10) : '')} onChange={(e) => setDate(e.target.value)} />
          <button className="btn btn-primary mt-4" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Spinner size={16} />} Save changes
          </button>
          <p className="mt-2 text-xs text-muted">When you change the story, {s.partnerFirstName} is asked to look at it and agree again.</p>
        </section>

        {/* Optional photos */}
        <section className="card p-5">
          <h2 className="mb-1 font-serif text-lg font-semibold">Photos</h2>
          <p className="mb-3 text-sm text-muted">Your matrimony profile photos are already used — nothing to upload. Add more only if you like (up to {s.maxPhotos}).</p>
          <div className="flex flex-wrap items-center gap-2">
            <select className="field !w-auto" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Photo type">
              {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <button className="btn btn-outline btn-sm" disabled={addPhotos.isPending || s.extraPhotos.length >= s.maxPhotos} onClick={() => fileRef.current?.click()}>
              {addPhotos.isPending ? <Spinner size={15} /> : <Icon name="plus" size={15} />} Add photos
            </button>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addPhotos.mutate(f); }} />
          </div>
          {!s.bridePhoto || !s.groomPhoto ? <p className="mt-3 rounded-lg bg-[#fff8e6] p-2.5 text-xs text-[#8c6100]">One of you has no profile photo yet. You can add a photo here, or add it to your profile.</p> : null}
          <div className="mt-4 grid grid-cols-3 gap-2">
            {s.extraPhotos.map((p) => (
              <div key={p.id} className="relative">
                <img src={p.url} alt="" className="aspect-square w-full rounded-lg object-cover" />
                {p.mine && (
                  <button className="absolute top-1 right-1 grid size-7 place-items-center rounded-full bg-black/60 text-white" onClick={() => removePhoto.mutate(p.id)} aria-label="Remove photo">
                    <Icon name="close" size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
