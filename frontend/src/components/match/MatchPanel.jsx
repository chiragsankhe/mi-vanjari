import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Avatar, Badge, ConfirmDialog, Icon, Modal, Spinner } from '../ui';
import { errorCode, errorMessage, get, post, put } from '../../lib/api';
import { fmtDate } from '../stories/WeddingStory';

export const STATUS_LABEL = {
  ACTIVE: ['green', 'Active · open to matches'],
  MATCH_CONFIRMATION_PENDING: ['gold', 'Match confirmation pending'],
  MATCHED: ['red', 'Matched ❤️'],
  ENGAGED: ['red', 'Engaged 💍'],
  MARRIED: ['red', 'Married 🎉'],
  PAUSED: ['gray', 'Paused'],
  INACTIVE: ['gray', 'Inactive'],
};

/** Refreshes everything a match change can touch (my status, lists, profile pages, story). */
export function useMatchRefresh() {
  const qc = useQueryClient();
  return () => ['match', 'profile', 'story', 'stories', 'requests'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
}

/** "We Found Our Match ❤️" on another member's profile page: send, or answer a request they sent you. */
export function MatchButton({ userId, firstName }) {
  const refresh = useMatchRefresh();
  const [confirm, setConfirm] = useState(false);
  const { data } = useQuery({ queryKey: ['match', 'with', userId], queryFn: () => get(`/match/with/${userId}`), retry: false });
  const fail = (e) => toast.error(errorCode(e) === 'MEMBERSHIP_REQUIRED' ? 'Matrimony membership is needed to send a match confirmation.' : errorMessage(e));
  const send = useMutation({ mutationFn: () => post('/match/requests', { targetUserId: userId }), onSuccess: () => { setConfirm(false); toast.success('Match confirmation sent'); refresh(); }, onError: fail });
  const answer = useMutation({ mutationFn: ({ id, a }) => post(`/match/requests/${id}/${a}`), onSuccess: (_r, v) => { setConfirm(false); toast.success(v.a === 'accept' ? 'Congratulations! ❤️' : 'Request declined'); refresh(); }, onError: fail });
  const cancel = useMutation({ mutationFn: (id) => post(`/match/requests/${id}/cancel`), onSuccess: () => { toast.success('Withdrawn'); refresh(); }, onError: fail });

  if (!data) return null;
  if (data.request?.direction === 'RECEIVED') {
    return (
      <div className="card border-gold/50 bg-[#fffaf0] p-4">
        <p className="text-sm"><b>{firstName}</b> wants to confirm <b>“We Found Our Match ❤️”</b> with you.</p>
        <div className="mt-3 flex gap-2">
          <button className="btn btn-primary btn-sm flex-1" onClick={() => setConfirm(true)}>Accept</button>
          <button className="btn btn-outline btn-sm flex-1" disabled={answer.isPending} onClick={() => answer.mutate({ id: data.request.id, a: 'reject' })}>Decline</button>
        </div>
        <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} loading={answer.isPending} confirmLabel="Yes, confirm our match" title={`Confirm ${firstName} as your life partner?`} onConfirm={() => answer.mutate({ id: data.request.id, a: 'accept' })}>
          Both of you will leave matchmaking (search, suggestions and new requests). Your MiVanjari accounts, chats and everything else stay exactly as they are. A private Wedding Story will be created for you to review.
        </ConfirmDialog>
      </div>
    );
  }
  if (data.request?.direction === 'SENT') {
    return (
      <div className="card p-4 text-sm">
        <p>Match confirmation sent to <b>{firstName}</b>. Waiting for their answer.</p>
        <button className="mt-2 text-xs font-semibold text-primary" disabled={cancel.isPending} onClick={() => cancel.mutate(data.request.id)}>Withdraw</button>
      </div>
    );
  }
  if (!data.canRequest) return null;
  return (
    <>
      <button className="btn btn-soft w-full" onClick={() => setConfirm(true)}>
        <Icon name="heart" size={17} /> We Found Our Match ❤️
      </button>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} loading={send.isPending} confirmLabel="Send confirmation" title={`Mark ${firstName} as your life partner?`} onConfirm={() => send.mutate()}>
        {firstName} will be asked to confirm. Nothing changes until they accept — your profiles stay visible meanwhile. Only {firstName} can confirm for themselves.
      </ConfirmDialog>
    </>
  );
}

/** Shown on an old link to a matched profile. No details, no request buttons. */
export function MatchedNotice({ p }) {
  const matched = p.matchedNotice;
  return (
    <div className="container-page grid min-h-[60vh] place-items-center py-16">
      <div className="card max-w-md p-10 text-center">
        <div className="text-5xl">{matched ? '❤️' : '⏸'}</div>
        <h1 className="mt-4 font-serif text-2xl font-semibold">{p.headline}</h1>
        <p className="mt-2 text-muted">{p.message}</p>
        <Link to="/matrimonial" className="btn btn-primary mt-6">Browse other profiles</Link>
      </div>
    </div>
  );
}

function CorrectionDialog({ open, onClose }) {
  const [reason, setReason] = useState('');
  const refresh = useMatchRefresh();
  const send = useMutation({
    mutationFn: () => post('/match/correction', { reason }),
    onSuccess: () => { toast.success('Sent to the admins. We will review it and tell you.'); onClose(); setReason(''); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Modal open={open} onClose={onClose} label="Ask for a correction">
      <div className="p-7">
        <h2 className="pr-8 font-serif text-2xl font-semibold">Ask for a correction</h2>
        <p className="mt-2 text-sm text-muted">If this match was confirmed by mistake, tell the admins why. They will review it; nothing changes until they approve, and both of you are told.</p>
        <textarea className="field mt-4 min-h-28" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why should this be corrected? (at least 10 characters)" />
        <div className="mt-5 flex justify-end gap-3">
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={reason.trim().length < 10 || send.isPending} onClick={() => send.mutate()}>{send.isPending && <Spinner size={16} />} Send</button>
        </div>
      </div>
    </Modal>
  );
}

/** Dashboard card (My profile): matchmaking status, incoming/outgoing confirmations, matched couple, story link. */
export function MatchDashboardCard() {
  const refresh = useMatchRefresh();
  const { data: m } = useQuery({ queryKey: ['match', 'me'], queryFn: () => get('/match/me'), retry: false });
  const [acceptFor, setAcceptFor] = useState(null);
  const [stageFor, setStageFor] = useState(null);
  const [correction, setCorrection] = useState(false);
  const fail = (e) => toast.error(errorMessage(e));
  const answer = useMutation({ mutationFn: ({ id, a }) => post(`/match/requests/${id}/${a}`), onSuccess: (_r, v) => { setAcceptFor(null); toast.success(v.a === 'accept' ? 'Congratulations! ❤️' : 'Request declined'); refresh(); }, onError: fail });
  const cancel = useMutation({ mutationFn: (id) => post(`/match/requests/${id}/cancel`), onSuccess: () => { toast.success('Withdrawn'); refresh(); }, onError: fail });
  const status = useMutation({ mutationFn: (s) => put('/match/status', { status: s }), onSuccess: () => { toast.success('Updated'); refresh(); }, onError: fail });
  const stage = useMutation({ mutationFn: (s) => put('/match/stage', { stage: s }), onSuccess: () => { setStageFor(null); toast.success('Updated'); refresh(); }, onError: fail });

  if (!m?.hasProfile) return null;
  const rel = m.relationship;
  if (!m.isMatrimonial && !rel && !m.incoming.length && !m.outgoing) return null;
  const [tone, label] = STATUS_LABEL[m.status] || STATUS_LABEL.ACTIVE;

  return (
    <section className="mt-5 rounded-xl border border-gold/40 bg-[#fffaf0] p-5" id="match">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-serif text-lg font-semibold"><Icon name="heart" size={18} className="text-primary" /> Matchmaking</h2>
        <Badge tone={tone}>{label}</Badge>
      </div>

      {m.incoming.map((r) => (
        <div key={r.id} className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-white p-3">
          <Avatar src={r.from?.photoUrl} name={r.from?.fullName} size={42} />
          <p className="min-w-0 flex-1 text-sm"><b>{r.from?.fullName}</b> asked to confirm <b>“We Found Our Match ❤️”</b> with you.</p>
          <div className="flex gap-2">
            <button className="btn btn-primary btn-sm" onClick={() => setAcceptFor(r)}>Accept</button>
            <button className="btn btn-outline btn-sm" disabled={answer.isPending} onClick={() => answer.mutate({ id: r.id, a: 'reject' })}>Decline</button>
          </div>
        </div>
      ))}
      {m.outgoing && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-white p-3 text-sm">
          <Avatar src={m.outgoing.to?.photoUrl} name={m.outgoing.to?.fullName} size={42} />
          <p className="min-w-0 flex-1">Waiting for <b>{m.outgoing.to?.fullName}</b> to confirm. Your profile stays visible meanwhile.</p>
          <button className="btn btn-outline btn-sm" disabled={cancel.isPending} onClick={() => cancel.mutate(m.outgoing.id)}>Withdraw</button>
        </div>
      )}

      {rel ? (
        <div className="mt-3 rounded-lg bg-white p-4">
          <div className="flex items-center gap-3">
            <Avatar src={rel.partner?.photoUrl} name={rel.partner?.fullName} size={52} />
            <div className="text-sm">
              <b className="block text-base">{rel.partner?.fullName}</b>
              <span className="text-muted">Matched on {fmtDate(rel.confirmedAt)}{rel.engagedAt && ` · Engaged ${fmtDate(rel.engagedAt)}`}{rel.marriedAt && ` · Married ${fmtDate(rel.marriedAt)}`}</span>
            </div>
          </div>
          <p className="mt-3 text-sm text-muted">Your profile is hidden from matchmaking. Your account, chats and every other part of MiVanjari carry on as usual.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {m.story && <Link to="/me/story" className="btn btn-primary btn-sm"><Icon name="heart" size={15} /> Wedding Story</Link>}
            {rel.stage === 'MATCHED' && <button className="btn btn-outline btn-sm" onClick={() => setStageFor('ENGAGED')}>We’re engaged 💍</button>}
            {rel.stage !== 'MARRIED' && <button className="btn btn-outline btn-sm" onClick={() => setStageFor('MARRIED')}>We’re married 🎉</button>}
            <button className="btn btn-ghost btn-sm" onClick={() => setCorrection(true)}>Ask for a correction</button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          {m.profileStatus === 'ACTIVE' ? (
            <>
              <span className="text-muted">Need a break from matchmaking?</span>
              <button className="btn btn-outline btn-sm" disabled={status.isPending} onClick={() => status.mutate('PAUSED')}>Pause</button>
              <button className="btn btn-ghost btn-sm" disabled={status.isPending} onClick={() => status.mutate('INACTIVE')}>Deactivate</button>
            </>
          ) : (
            <>
              <span className="text-muted">Your matrimony profile is hidden from search while {m.profileStatus === 'PAUSED' ? 'paused' : 'inactive'}.</span>
              <button className="btn btn-primary btn-sm" disabled={status.isPending} onClick={() => status.mutate('ACTIVE')}>Resume matchmaking</button>
            </>
          )}
        </div>
      )}

      <ConfirmDialog open={Boolean(acceptFor)} onClose={() => setAcceptFor(null)} loading={answer.isPending} confirmLabel="Yes, confirm our match" title={`Confirm ${acceptFor?.from?.fullName} as your life partner?`} onConfirm={() => answer.mutate({ id: acceptFor.id, a: 'accept' })}>
        Both of you will leave matchmaking. Your accounts, chats and all other features stay as they are, and a private Wedding Story will be created for you to review.
      </ConfirmDialog>
      <ConfirmDialog open={Boolean(stageFor)} onClose={() => setStageFor(null)} loading={stage.isPending} confirmLabel="Yes, update" title={stageFor === 'ENGAGED' ? 'Mark as engaged?' : 'Mark as married?'} onConfirm={() => stage.mutate(stageFor)}>
        {rel?.partner?.fullName} will be told about this update.
      </ConfirmDialog>
      <CorrectionDialog open={correction} onClose={() => setCorrection(false)} />
    </section>
  );
}
