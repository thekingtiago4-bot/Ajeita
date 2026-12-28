import { type NotificationLink } from '@ajeita/shared';
import { type Href } from 'expo-router';

/** Deep-link target of a notification (also used for push taps). */
export function hrefFor(link: NotificationLink): Href {
  switch (link.screen) {
    case 'request':
      return { pathname: '/request/[id]', params: { id: link.id } };
    case 'booking':
      return { pathname: '/booking/[id]', params: { id: link.id } };
    case 'opportunity':
      return { pathname: '/opportunity/[id]', params: { id: link.id } };
    case 'conversation':
      return { pathname: '/conversation/[id]', params: { id: link.id } };
    case 'urgent':
      return { pathname: '/urgent/[id]', params: { id: link.id } };
    case 'agenda':
      return '/agenda';
    case 'recurring':
      return { pathname: '/recurring/[id]', params: { id: link.id } };
    case 'category':
      return { pathname: '/category/[slug]', params: { slug: link.slug } };
  }
}
