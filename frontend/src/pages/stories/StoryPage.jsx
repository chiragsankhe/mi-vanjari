import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { EmptyState, PageLoader } from '../../components/ui';
import { WeddingStory } from '../../components/stories/WeddingStory';
import { get } from '../../lib/api';

/** Public page for one approved Wedding Story (/stories/:id). */
export default function StoryPage() {
  const { id } = useParams();
  const { data, isLoading, isError } = useQuery({ queryKey: ['stories', 'published', id], queryFn: () => get(`/stories/published/${id}`), retry: false });
  if (isLoading) return <PageLoader />;
  if (isError)
    return (
      <div className="container-page py-12">
        <EmptyState icon="heart" title="This story is not available" action={<Link to="/matrimonial" className="btn btn-primary">Browse matrimony</Link>}>
          It may have been taken down or is not public yet.
        </EmptyState>
      </div>
    );
  return <WeddingStory story={data} />;
}
