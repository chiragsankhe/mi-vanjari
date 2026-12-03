import { useInfiniteQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Icon, Img, Skeleton } from '../ui';
import { get } from '../../lib/api';
import { STORY_TITLE } from './WeddingStory';

function StoryCard({ s }) {
  return (
    <Link to={`/stories/${s.id}`} className="card card-hover group flex h-full flex-col overflow-hidden">
      <div className="relative flex h-44 items-center justify-center bg-[radial-gradient(circle_at_50%_20%,#6d1424,#2a0a12)]">
        <Img src={s.bridePhoto} alt={s.brideName} className="size-24 rounded-full border-[3px] border-[#e3b55d] object-cover" fallbackIcon="user" />
        <span className="z-10 -mx-3 text-xl text-[#ff8fa3]">❤</span>
        <Img src={s.groomPhoto} alt={s.groomName} className="size-24 rounded-full border-[3px] border-[#e3b55d] object-cover" fallbackIcon="user" />
      </div>
      <div className="flex flex-1 flex-col p-5">
        <b className="font-serif text-lg leading-snug">
          {s.brideName} <span className="text-primary">&amp;</span> {s.groomName}
        </b>
        <span className="mt-1 text-[11px] font-bold tracking-wider text-primary uppercase">{STORY_TITLE}</span>
        {s.excerpt && <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted">{s.excerpt}</p>}
        <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-semibold text-primary">
          View Story <Icon name="arrow" size={15} className="transition group-hover:translate-x-1" />
        </span>
      </div>
    </Link>
  );
}

/**
 * Responsive carousel of approved, published Wedding Stories (fetched live — new approvals appear on their own).
 * variant="home" renders nothing while there are no stories; "browse" shows a friendly empty message.
 */
export function StoriesCarousel({ variant = 'browse', className = '' }) {
  const scroller = useRef(null);
  const q = useInfiniteQuery({
    queryKey: ['stories', 'published'],
    queryFn: ({ pageParam }) => get('/stories/published', { page: pageParam, limit: 8 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    staleTime: 60_000,
  });
  const items = q.data?.pages.flatMap((p) => p.items) || [];
  const total = q.data?.pages[0]?.total || 0;

  const go = (dir) => {
    const el = scroller.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: 'smooth' });
    // near the end → fetch the next page of stories
    if (dir > 0 && q.hasNextPage && !q.isFetchingNextPage && el.scrollLeft + el.clientWidth * 1.9 >= el.scrollWidth) q.fetchNextPage();
  };

  if (q.isLoading) return variant === 'home' ? null : <div className={`container-page ${className}`}><Skeleton className="h-64" /></div>;
  if (q.isError || !items.length) {
    if (variant === 'home') return null;
    return (
      <section className={`container-page ${className}`}>
        <div className="card flex items-center gap-3 p-5 text-sm text-muted">
          <span className="text-2xl">❤️</span>
          <span>
            <b className="text-ink">Wedding Stories</b> — couples who find their match through MiVanjari can share their story here. Yours could be the first.
          </span>
        </div>
      </section>
    );
  }

  return (
    <section className={`container-page ${className}`} aria-label="Wedding Stories">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <p className="eyebrow !mb-1">वैवाहिक गाथा</p>
          <h2 className="font-serif text-2xl font-semibold sm:text-3xl">{STORY_TITLE}</h2>
          <p className="mt-1 text-sm text-muted">{total} {total === 1 ? 'couple has' : 'couples have'} found their life partner through MiVanjari.</p>
        </div>
        {items.length > 1 && (
          <div className="hidden gap-2 sm:flex">
            <button className="grid size-10 place-items-center rounded-full border border-line bg-white hover:bg-sand" onClick={() => go(-1)} aria-label="Previous stories">
              <Icon name="arrow" size={17} className="rotate-180" />
            </button>
            <button className="grid size-10 place-items-center rounded-full border border-line bg-white hover:bg-sand" onClick={() => go(1)} aria-label="Next stories">
              <Icon name="arrow" size={17} />
            </button>
          </div>
        )}
      </div>
      <div ref={scroller} className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden" onScroll={(e) => {
        const el = e.currentTarget;
        if (q.hasNextPage && !q.isFetchingNextPage && el.scrollLeft + el.clientWidth * 1.5 >= el.scrollWidth) q.fetchNextPage();
      }}>
        {items.map((s) => (
          <div key={s.id} className="w-[84%] shrink-0 snap-start sm:w-[calc(50%-8px)] lg:w-[calc(33.333%-11px)]">
            <StoryCard s={s} />
          </div>
        ))}
      </div>
    </section>
  );
}
