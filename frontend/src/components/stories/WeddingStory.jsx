import { lazy, Suspense } from 'react';
import { Icon, Img, Reveal } from '../ui';

const StoryScene = lazy(() => import('./StoryScene'));

export const STORY_TITLE = 'We Found Our Match ❤️';

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : null);

/** Arched portrait frame — the same for every couple. */
function Portrait({ src, name }) {
  return (
    <div className="w-[130px] sm:w-[190px]">
      <div className="rounded-[100px_100px_14px_14px] border border-[#e3b55d]/70 bg-white/10 p-1.5 backdrop-blur-sm">
        <Img src={src} alt={name} className="aspect-[3/4] w-full rounded-[94px_94px_10px_10px] object-cover" fallbackIcon="user" />
      </div>
      <p className="mt-3 text-center font-serif text-base font-semibold text-white sm:text-lg">{name}</p>
    </div>
  );
}

/**
 * THE Wedding Story page. One layout, typography, colour theme, animation and set of sections for every couple;
 * only the names, photos, dates and the couple's own words change.
 * `story` is either the public shape or the private preview shape (same fields).
 */
export function WeddingStory({ story, preview = false }) {
  const gallery = [
    ...(story.bridePhotos || []).map((url) => ({ url, label: story.brideName })),
    ...(story.groomPhotos || []).map((url) => ({ url, label: story.groomName })),
    ...(story.extraPhotos || []).map((p) => ({ url: p.url, label: 'Our celebration' })),
  ].filter((p, i, all) => p.url && all.findIndex((x) => x.url === p.url) === i);
  const showGallery = gallery.length > 2 || (story.extraPhotos?.length || 0) > 0;

  return (
    <article>
      {/* 1 · Couple, names, title and the standard Three.js animation */}
      <header className="relative isolate overflow-hidden bg-[radial-gradient(circle_at_50%_30%,#6d1424_0%,#2a0a12_70%)] text-white">
        <Suspense fallback={null}>
          <StoryScene />
        </Suspense>
        <div className="container-page relative z-10 flex min-h-[620px] flex-col items-center justify-center gap-7 py-14 text-center">
          {preview && <span className="rounded-full border border-white/30 bg-white/10 px-3 py-1 text-[11px] font-bold tracking-wider uppercase">Private preview</span>}
          <p className="eyebrow justify-center !text-[#e3b55d]">वैवाहिक गाथा · Wedding Story</p>
          <h1 className="font-serif text-4xl font-semibold tracking-tight sm:text-6xl">{story.title || STORY_TITLE}</h1>
          <div className="flex items-end justify-center gap-4 sm:gap-8">
            <Portrait src={story.bridePhoto} name={story.brideName} />
            <span className="mb-16 animate-float text-3xl text-[#ff8fa3] sm:text-5xl">❤</span>
            <Portrait src={story.groomPhoto} name={story.groomName} />
          </div>
          <p className="max-w-md text-sm text-white/85 sm:text-base">
            {story.brideName} <span className="text-[#ff8fa3]">&amp;</span> {story.groomName}
          </p>
        </div>
      </header>

      {/* 2 · Dates and story */}
      <section className="bg-[#fbf7f1] py-12">
        <div className="container-page max-w-3xl">
          <Reveal className="grid gap-3 sm:grid-cols-2">
            <div className="card flex items-center gap-3 p-4">
              <span className="grid size-10 place-items-center rounded-full bg-primary-soft text-primary">
                <Icon name="heart" size={18} />
              </span>
              <span>
                <small className="block text-[11px] tracking-wider text-muted uppercase">Match confirmed</small>
                <b>{fmtDate(story.matchedAt)}</b>
              </span>
            </div>
            {story.weddingDate && (
              <div className="card flex items-center gap-3 p-4">
                <span className="grid size-10 place-items-center rounded-full bg-gold-soft text-[#9c7000]">
                  <Icon name="calendar" size={18} />
                </span>
                <span>
                  <small className="block text-[11px] tracking-wider text-muted uppercase">Wedding date</small>
                  <b>{fmtDate(story.weddingDate)}</b>
                </span>
              </div>
            )}
          </Reveal>

          {(story.body || preview) && (
            <Reveal className="card mt-5 p-6 sm:p-8">
              <h2 className="mb-3 font-serif text-2xl font-semibold">Our story</h2>
              {story.body ? <p className="leading-[1.9] whitespace-pre-line text-[#4a3a30]">{story.body}</p> : <p className="text-sm text-muted italic">Your story is empty. Add a few lines about how you met and what made you say yes.</p>}
            </Reveal>
          )}

          {/* 3 · Photos (profile photos by default, optional extras) */}
          {showGallery && (
            <Reveal className="mt-8">
              <h2 className="mb-4 font-serif text-2xl font-semibold">Moments</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {gallery.map((p) => (
                  <Img key={p.url} src={p.url} alt={p.label} className="aspect-[4/5] w-full rounded-xl object-cover shadow-[var(--shadow-card)]" fallbackIcon="image" />
                ))}
              </div>
            </Reveal>
          )}
        </div>
      </section>
    </article>
  );
}
