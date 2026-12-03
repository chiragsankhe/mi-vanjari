import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Avatar, Badge, EmptyState, Icon, Modal, Skeleton, Spinner, Tabs } from '../../components/ui';
import { errorMessage, get, post } from '../../lib/api';
import { fmtDate } from '../../components/stories/WeddingStory';
import { useAuth } from '../../store/auth';
import { timeAgo } from '../../lib/utils';

const SUBS = [
  { value: 'overview', label: 'Overview' },
  { value: 'profiles', label: 'Profiles' },
  { value: 'requests', label: 'Match requests' },
  { value: 'matches', label: 'Couples' },
  { value: 'stories', label: 'Wedding Stories' },
  { value: 'corrections', label: 'Corrections' },
  { value: 'history', label: 'History' },
];
const TONE = { ACTIVE: 'green', PAUSED: 'gray', INACTIVE: 'gray', MATCHED: 'red', ENGAGED: 'red', MARRIED: 'red', PENDING: 'gold', ACCEPTED: 'green', REJECTED: 'red', CANCELLED: 'gray', CLOSED: 'gray', AWAITING_CONSENT: 'gold', PENDING_REVIEW: 'blue', PUBLISHED: 'green', UNPUBLISHED: 'gray', GRANTED: 'green', DECLINED: 'red', REVOKED: 'red' };
const pretty = (s) => String(s || '').replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

function Chips({ options, value, onChange, counts }) {
  return (
    <div className="mb-4 flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o} className={`chip ${value === o ? 'chip-on' : ''}`} onClick={() => onChange(o)}>
          {pretty(o) || 'All'}
        </button>
      ))}
    </div>
  );
}

function Pager({ data, page, setPage }) {
  if (!data || data.total <= data.limit) return null;
  return (
    <div className="mt-4 flex items-center justify-center gap-3 text-sm">
      <button className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span className="text-muted">Page {page} of {Math.ceil(data.total / data.limit)}</span>
      <button className="btn btn-outline btn-sm" disabled={!data.hasMore} onClick={() => setPage(page + 1)}>Next</button>
    </div>
  );
}

/** One paginated list with a status filter. */
function useList(path, key, filterValue) {
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['admin', 'lifecycle', path, filterValue, page], queryFn: () => get(`/admin/lifecycle/${path}`, { [key]: filterValue, page }), placeholderData: (prev) => prev });
  return { q, page, setPage };
}

function Person({ p }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar src={p?.profilePhotoUrl} name={p?.fullName} size={32} />
      <span className="min-w-0 truncate text-sm font-semibold">{p?.fullName || '—'}<small className="block truncate font-normal text-muted">{p?.currentCity}</small></span>
    </span>
  );
}

function Overview({ go }) {
  const { data } = useQuery({ queryKey: ['admin', 'lifecycle', 'summary'], queryFn: () => get('/admin/lifecycle/summary') });
  if (!data) return <Skeleton className="mt-5 h-40" />;
  const block = (title, map, order, sub) => (
    <div className="card p-5">
      <h3 className="mb-3 font-serif text-lg font-semibold">{title}</h3>
      <div className="grid grid-cols-2 gap-2">
        {order.map(([k, label, filter]) => (
          <button key={k} className="rounded-lg border border-line p-3 text-left hover:bg-sand" onClick={() => go(sub, filter || k)}>
            <b className="block font-serif text-2xl">{map?.[k] || 0}</b>
            <span className="text-xs text-muted">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div className="mt-5 grid gap-4 md:grid-cols-2">
      {block('Matrimony profiles', data.profiles, [['ACTIVE', 'Active'], ['PAUSED', 'Paused'], ['INACTIVE', 'Inactive'], ['MATCHED', 'Matched'], ['ENGAGED', 'Engaged'], ['MARRIED', 'Married']], 'profiles')}
      {block('Match confirmations', data.requests, [['PENDING', 'Pending'], ['ACCEPTED', 'Accepted'], ['REJECTED', 'Rejected'], ['CANCELLED', 'Cancelled']], 'requests')}
      {block('Couples', data.matches, [['MATCHED', 'Matched'], ['ENGAGED', 'Engaged'], ['MARRIED', 'Married'], ['CLOSED', 'Reversed']], 'matches')}
      {block('Wedding Stories', data.stories, [['PENDING_REVIEW', 'Needs review'], ['AWAITING_CONSENT', 'Awaiting consent'], ['PUBLISHED', 'Published'], ['REJECTED', 'Rejected'], ['UNPUBLISHED', 'Unpublished']], 'stories')}
      <button className="card card-hover p-5 text-left md:col-span-2" onClick={() => go('corrections')}>
        <b className="font-serif text-2xl">{data.openCorrections}</b> <span className="text-sm text-muted">open correction request(s) from members</span>
      </button>
    </div>
  );
}

function Profiles({ initial }) {
  const [status, setStatus] = useState(initial || 'ACTIVE');
  const { q, page, setPage } = useList('profiles', 'status', status);
  return (
    <div className="mt-5">
      <Chips options={['ACTIVE', 'PAUSED', 'INACTIVE', 'MATCHED', 'ENGAGED', 'MARRIED']} value={status} onChange={(s) => { setStatus(s); setPage(1); }} />
      {!q.data ? <Skeleton className="h-40" /> : !q.data.items.length ? <EmptyState icon="user" title="No profiles">Nothing in this status.</EmptyState> : (
        <ul className="space-y-2">
          {q.data.items.map((p) => (
            <li key={p.id} className="card flex items-center justify-between gap-3 p-3">
              <Person p={p} />
              <span className="text-right text-xs text-muted">{p.matrimonyStatusChangedAt ? `since ${timeAgo(p.matrimonyStatusChangedAt)}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
      <Pager data={q.data} page={page} setPage={setPage} />
    </div>
  );
}

function Requests({ initial }) {
  const [status, setStatus] = useState(initial || 'PENDING');
  const { q, page, setPage } = useList('requests', 'status', status);
  return (
    <div className="mt-5">
      <Chips options={['PENDING', 'REJECTED', 'CANCELLED', 'ACCEPTED']} value={status} onChange={(s) => { setStatus(s); setPage(1); }} />
      {!q.data ? <Skeleton className="h-40" /> : !q.data.items.length ? <EmptyState icon="heart" title="No requests">Nothing in this status.</EmptyState> : (
        <ul className="space-y-2">
          {q.data.items.map((r) => (
            <li key={r.id} className="card grid items-center gap-2 p-3 sm:grid-cols-[1fr_auto_1fr_auto]">
              <Person p={r.initiator} />
              <Icon name="arrow" size={16} className="hidden text-muted sm:block" />
              <Person p={r.receiver} />
              <span className="text-xs text-muted">{timeAgo(r.createdAt)}{r.closeReason ? ` · ${pretty(r.closeReason)}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
      <Pager data={q.data} page={page} setPage={setPage} />
    </div>
  );
}

function ReasonBox({ onSubmit, busy, label, danger }) {
  const [reason, setReason] = useState('');
  return (
    <div className="space-y-2">
      <textarea className="field min-h-20" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required, at least 10 characters) — kept in the audit trail and sent to both members" />
      <button className={`btn btn-sm ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy || reason.trim().length < 10} onClick={() => onSubmit(reason.trim())}>
        {busy && <Spinner size={14} />} {label}
      </button>
    </div>
  );
}

function MatchDetail({ id, onClose }) {
  const qc = useQueryClient();
  const isAdmin = useAuth((s) => s.user.role) === 'ADMIN';
  const { data: m } = useQuery({ queryKey: ['admin', 'lifecycle', 'match', id], queryFn: () => get(`/admin/lifecycle/matches/${id}`) });
  const [stage, setStage] = useState('MATCHED');
  const done = () => { qc.invalidateQueries({ queryKey: ['admin', 'lifecycle'] }); toast.success('Done. Both members were notified.'); };
  const reverse = useMutation({ mutationFn: (reason) => post(`/admin/lifecycle/matches/${id}/reverse`, { reason }), onSuccess: done, onError: (e) => toast.error(errorMessage(e)) });
  const change = useMutation({ mutationFn: (reason) => post(`/admin/lifecycle/matches/${id}/stage`, { stage, reason }), onSuccess: done, onError: (e) => toast.error(errorMessage(e)) });

  return (
    <Modal open onClose={onClose} label="Match details" className="sm:w-[min(760px,100%)]">
      <div className="max-h-[85vh] overflow-y-auto p-6">
        {!m ? <Skeleton className="h-60" /> : (
          <>
            <h2 className="pr-8 font-serif text-2xl font-semibold">{m.bride.fullName} <span className="text-primary">&amp;</span> {m.groom.fullName}</h2>
            <p className="mt-1 text-sm text-muted">Confirmed {fmtDate(m.confirmedAt)} · <Badge tone={TONE[m.stage]}>{pretty(m.stage === 'CLOSED' ? 'reversed' : m.stage)}</Badge></p>
            {m.closedReason && <p className="mt-2 rounded-lg bg-sand p-2.5 text-sm">Reversed: {m.closedReason}</p>}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {[['Bride', m.bride], ['Groom', m.groom]].map(([l, p]) => (
                <div key={l} className="rounded-lg border border-line p-3">
                  <small className="text-muted">{l}</small>
                  <Person p={p} />
                  <small className="mt-1 block text-muted">{p.user?.phone || p.user?.email} · now {pretty(p.matrimonyStatus)}</small>
                </div>
              ))}
            </div>
            {m.story && (
              <div className="mt-4 rounded-lg border border-line p-3 text-sm">
                <b>Wedding Story:</b> <Badge tone={TONE[m.story.status]}>{pretty(m.story.status)}</Badge>
                <ul className="mt-2 space-y-1">
                  {m.story.consents.map((c) => <li key={c.id}>{c.user.profile?.fullName}: <Badge tone={TONE[c.status]}>{pretty(c.status)}</Badge> <small className="text-muted">{c.decidedAt ? timeAgo(c.decidedAt) : ''} · {c.version}</small></li>)}
                </ul>
              </div>
            )}
            {m.corrections.length > 0 && (
              <div className="mt-4 rounded-lg border border-gold/50 bg-[#fffaf0] p-3 text-sm">
                <b>Correction requests</b>
                {m.corrections.map((c) => <p key={c.id} className="mt-1">“{c.reason}” <Badge tone={c.status === 'OPEN' ? 'gold' : 'gray'}>{pretty(c.status)}</Badge></p>)}
              </div>
            )}
            <h3 className="mt-5 mb-2 font-serif text-lg font-semibold">History</h3>
            <ol className="space-y-1.5 border-l-2 border-line pl-4 text-sm">
              {m.history.map((h) => (
                <li key={h.id}>
                  <b>{pretty(h.action)}</b> {h.previousStatus && <span className="text-muted">{pretty(h.previousStatus)} → {pretty(h.newStatus)}</span>} {h.reason && <i className="text-muted">“{h.reason}”</i>}
                  <small className="block text-muted">{new Date(h.createdAt).toLocaleString('en-IN')} · {h.actorRole}</small>
                </li>
              ))}
            </ol>
            {isAdmin && m.stage !== 'CLOSED' && (
              <div className="mt-6 grid gap-5 border-t border-line pt-5 md:grid-cols-2">
                <div>
                  <h3 className="mb-2 font-semibold">Correct the stage</h3>
                  <select className="field mb-2" value={stage} onChange={(e) => setStage(e.target.value)}>
                    {['MATCHED', 'ENGAGED', 'MARRIED'].filter((s) => s !== m.stage).map((s) => <option key={s} value={s}>{pretty(s)}</option>)}
                  </select>
                  <ReasonBox label="Apply correction" busy={change.isPending} onSubmit={(r) => change.mutate(r)} />
                </div>
                <div>
                  <h3 className="mb-2 font-semibold text-primary">Reverse this match</h3>
                  <p className="mb-2 text-xs text-muted">Only after verifying it was wrong. Both profiles return to Active, the story is unpublished, and both members are told.</p>
                  <ReasonBox danger label="Reverse match" busy={reverse.isPending} onSubmit={(r) => reverse.mutate(r)} />
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

function Matches({ initial }) {
  const [stage, setStage] = useState(initial || 'MATCHED');
  const [open, setOpen] = useState(null);
  const { q, page, setPage } = useList('matches', 'stage', stage);
  return (
    <div className="mt-5">
      <Chips options={['MATCHED', 'ENGAGED', 'MARRIED', 'CLOSED']} value={stage} onChange={(s) => { setStage(s); setPage(1); }} />
      {!q.data ? <Skeleton className="h-40" /> : !q.data.items.length ? <EmptyState icon="heart" title="No couples">Nothing in this stage.</EmptyState> : (
        <ul className="space-y-2">
          {q.data.items.map((m) => (
            <li key={m.id} className="card grid items-center gap-2 p-3 sm:grid-cols-[1fr_1fr_auto_auto]">
              <Person p={m.bride} />
              <Person p={m.groom} />
              <span className="text-xs text-muted">{fmtDate(m.confirmedAt)}{m.story && ` · story: ${pretty(m.story.status)}`}</span>
              <button className="btn btn-outline btn-sm" onClick={() => setOpen(m.id)}>Details</button>
            </li>
          ))}
        </ul>
      )}
      <Pager data={q.data} page={page} setPage={setPage} />
      {open && <MatchDetail id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function StoryRow({ s }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const act = useMutation({
    mutationFn: (a) => post(`/admin/lifecycle/stories/${s.id}/${a}`, { note }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'lifecycle'] }); qc.invalidateQueries({ queryKey: ['stories'] }); setNote(''); toast.success('Done'); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const bothOk = s.consents.length === 2 && s.consents.every((c) => c.status === 'GRANTED');
  const photos = [...(s.bride.photos || []), ...(s.groom.photos || [])].map((p) => p.url);
  return (
    <li className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b className="font-serif text-lg">{s.brideName} <span className="text-primary">&amp;</span> {s.groomName}</b>
        <Badge tone={TONE[s.status]}>{pretty(s.status)}</Badge>
      </div>
      <p className="mt-1 text-xs text-muted">Matched {fmtDate(s.matchedAt)}{s.weddingDate && ` · wedding ${fmtDate(s.weddingDate)}`}</p>
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        {s.consents.map((c) => <Badge key={c.id} tone={TONE[c.status]}>{c.name?.split(' ')[0]}: {pretty(c.status)}</Badge>)}
      </div>
      {s.body && <p className="mt-3 rounded-lg bg-sand p-3 text-sm whitespace-pre-line">{s.body}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {[...new Set([...photos, ...s.photos.map((p) => p.url)])].slice(0, 10).map((u) => <img key={u} src={u} alt="" className="size-16 rounded-lg object-cover" />)}
      </div>
      {s.adminNote && <p className="mt-2 text-xs text-muted">Last note: {s.adminNote}</p>}
      {['PENDING_REVIEW', 'PUBLISHED'].includes(s.status) && (
        <div className="mt-3 space-y-2">
          <input className="field" maxLength={500} placeholder={s.status === 'PUBLISHED' ? 'Reason (required to unpublish or reject)' : 'Note for the couple (required to reject)'} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            {s.status === 'PENDING_REVIEW' && <button className="btn btn-primary btn-sm" disabled={act.isPending || !bothOk} onClick={() => act.mutate('approve')} title={bothOk ? '' : 'Both members must have consented'}>{act.isPending && <Spinner size={14} />} Approve &amp; publish</button>}
            {s.status === 'PENDING_REVIEW' && <button className="btn btn-outline btn-sm" disabled={act.isPending || !note.trim()} onClick={() => act.mutate('reject')}>Reject</button>}
            {s.status === 'PUBLISHED' && <button className="btn btn-outline btn-sm" disabled={act.isPending || !note.trim()} onClick={() => act.mutate('unpublish')}>Unpublish</button>}
          </div>
        </div>
      )}
    </li>
  );
}

function Stories({ initial }) {
  const [status, setStatus] = useState(initial || 'PENDING_REVIEW');
  const { q, page, setPage } = useList('stories', 'status', status);
  return (
    <div className="mt-5">
      <Chips options={['PENDING_REVIEW', 'AWAITING_CONSENT', 'PUBLISHED', 'REJECTED', 'UNPUBLISHED']} value={status} onChange={(s) => { setStatus(s); setPage(1); }} />
      {!q.data ? <Skeleton className="h-40" /> : !q.data.items.length ? <EmptyState icon="heart" title="No stories">Nothing in this status.</EmptyState> : <ul className="space-y-3">{q.data.items.map((s) => <StoryRow key={s.id} s={s} />)}</ul>}
      <Pager data={q.data} page={page} setPage={setPage} />
    </div>
  );
}

function Corrections() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(null);
  const { q, page, setPage } = useList('corrections', 'status', 'open');
  const [dismiss, setDismiss] = useState(null);
  const d = useMutation({
    mutationFn: ({ id, reason }) => post(`/admin/lifecycle/corrections/${id}/dismiss`, { reason }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'lifecycle'] }); setDismiss(null); toast.success('Dismissed'); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="mt-5">
      {!q.data ? <Skeleton className="h-40" /> : !q.data.items.length ? <EmptyState icon="check" title="No open requests">Members have not asked for any correction.</EmptyState> : (
        <ul className="space-y-2">
          {q.data.items.map((c) => (
            <li key={c.id} className="card p-4">
              <p className="text-sm"><b>{c.reporter?.fullName}</b> · {timeAgo(c.createdAt)}</p>
              <p className="mt-1 text-sm">“{c.reason}”</p>
              <div className="mt-3 flex gap-2">
                <button className="btn btn-primary btn-sm" onClick={() => setOpen(c.matchId)}>Review match</button>
                <button className="btn btn-outline btn-sm" onClick={() => setDismiss(c.id)}>Dismiss…</button>
              </div>
              {dismiss === c.id && <div className="mt-3"><ReasonBox label="Dismiss request" busy={d.isPending} onSubmit={(reason) => d.mutate({ id: c.id, reason })} /></div>}
            </li>
          ))}
        </ul>
      )}
      <Pager data={q.data} page={page} setPage={setPage} />
      {open && <MatchDetail id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function History() {
  const [type, setType] = useState('');
  const { q, page, setPage } = useList('history', 'entityType', type || undefined);
  return (
    <div className="mt-5">
      <Chips options={['', 'MATCH_REQUEST', 'MATCH', 'PROFILE', 'STORY']} value={type} onChange={(t) => { setType(t); setPage(1); }} />
      {!q.data ? <Skeleton className="h-40" /> : !q.data.items.length ? <EmptyState icon="info" title="No history yet">Lifecycle changes appear here.</EmptyState> : (
        <ul className="space-y-2">
          {q.data.items.map((h) => (
            <li key={h.id} className="card p-3 text-sm">
              <b>{pretty(h.action)}</b> <Badge tone="gray">{pretty(h.entityType)}</Badge> {h.previousStatus && <span className="text-muted">{pretty(h.previousStatus)} → {pretty(h.newStatus)}</span>}
              <p className="text-xs text-muted">{h.profileNames.join(' · ')} · {h.actorRole} · {new Date(h.createdAt).toLocaleString('en-IN')}</p>
              {h.reason && <p className="mt-1 text-xs italic">“{h.reason}”</p>}
            </li>
          ))}
        </ul>
      )}
      <Pager data={q.data} page={page} setPage={setPage} />
    </div>
  );
}

/** Admin → Matrimony Lifecycle: profiles by status, match requests, couples, Wedding Story review, corrections, audit history. */
export function AdminLifecycle() {
  const [params, setParams] = useSearchParams();
  const sub = params.get('sub') || 'overview';
  const filter = params.get('f') || undefined;
  const go = (s, f) => setParams(f ? { tab: 'lifecycle', sub: s, f } : { tab: 'lifecycle', sub: s }, { replace: true });
  return (
    <div className="mt-4">
      <Tabs id="lifecycle" value={sub} onChange={(v) => go(v)} tabs={SUBS} />
      {sub === 'overview' && <Overview go={go} />}
      {sub === 'profiles' && <Profiles key={filter} initial={filter} />}
      {sub === 'requests' && <Requests key={filter} initial={filter} />}
      {sub === 'matches' && <Matches key={filter} initial={filter} />}
      {sub === 'stories' && <Stories key={filter} initial={filter} />}
      {sub === 'corrections' && <Corrections />}
      {sub === 'history' && <History />}
    </div>
  );
}
