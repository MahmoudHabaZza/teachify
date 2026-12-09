import type { ReactNode } from "react";
import type { TopbarSocialPlatform } from "@/features/homepage/news/types";

const icons: Record<TopbarSocialPlatform, ReactNode> = {
  facebook: <path fill="currentColor" d="M13.45 21v-8h2.7l.4-3h-3.1V8.1c0-.9.3-1.6 1.6-1.6h1.7V3.8c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.3V10H7.5v3h2.65v8h3.3Z" />,
  instagram: <>
    <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="2" />
    <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
    <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
  </>,
  youtube: <>
    <path d="M21 7.3a2.8 2.8 0 0 0-2-2C17.3 4.8 12 4.8 12 4.8s-5.3 0-7 .5a2.8 2.8 0 0 0-2 2A29 29 0 0 0 2.5 12a29 29 0 0 0 .5 4.7 2.8 2.8 0 0 0 2 2c1.7.5 7 .5 7 .5s5.3 0 7-.5a2.8 2.8 0 0 0 2-2A29 29 0 0 0 21.5 12a29 29 0 0 0-.5-4.7Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="m10 15.5 5-3.5-5-3.5v7Z" fill="currentColor" />
  </>,
  whatsapp: <>
    <path d="M20.2 11.8a8.2 8.2 0 0 1-12.1 7.1L3.5 20l1.2-4.4a8.2 8.2 0 1 1 15.5-3.8Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M8.2 8.3c.2-.4.4-.4.7-.4h.5c.2 0 .4.1.5.4l.7 1.7c.1.2.1.4-.1.6l-.5.6c-.2.2-.2.4 0 .6.6 1 1.4 1.7 2.4 2.2.2.1.4.1.6-.1l.7-.8c.2-.2.4-.2.6-.1l1.6.8c.2.1.3.3.3.5 0 .4-.2 1.1-.7 1.5-.5.4-1.1.6-1.8.4-1-.2-2.3-.8-3.6-1.9-1.1-1-2.1-2.3-2.4-3.2-.4-.9-.1-1.9.5-2.8Z" fill="currentColor" />
  </>,
  x: <path fill="currentColor" d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3L12 14.8 5.7 22H2.5l7.3-8.5L2 2h6.5l4.5 6.7L18.9 2Zm-1.1 18h1.7L7.5 3.9H5.7L17.8 20Z" />,
  tiktok: <path fill="currentColor" d="M19.6 7.2a6.3 6.3 0 0 1-3.9-1.4v8.1a5.7 5.7 0 1 1-5.7-5.7c.4 0 .8 0 1.1.1v3.2a2.7 2.7 0 1 0 1.6 2.4V2h3.1c.2 2.1 1.8 3.8 3.8 4.1v3.1Z" />,
  telegram: <path fill="currentColor" d="m21.5 4.1-3.2 15.1c-.2 1.1-.9 1.3-1.8.8l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1 9.3-8.4c.4-.4-.1-.6-.6-.2L5.7 12.8.8 11.3c-1.1-.3-1.1-1 .2-1.5L20 2.4c.9-.3 1.7.2 1.5 1.7Z" />,
  linkedin: <path fill="currentColor" d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM3 9.75h3.96V21H3V9.75Zm6.44 0h3.8v1.54h.05c.53-1 1.82-2.05 3.75-2.05 4 0 4.74 2.64 4.74 6.07V21h-3.96v-5.03c0-1.2-.02-2.74-1.67-2.74-1.67 0-1.93 1.3-1.93 2.65V21H9.44V9.75Z" />,
  snapchat: <path fill="currentColor" d="M12 2.2c-2.8 0-4.3 2-4.3 4.6 0 .8.1 1.5.2 2.2-.5.3-1.3.1-2.1-.3-.5-.2-1-.4-1.1 0-.1.5.6 1.2 1.4 1.6.4.2 1 .5 1.2.8-.2 1.9-1.1 3.6-2.6 4.7-.7.5-1.5.8-2.1 1-.4.1-.4.7.1.9.7.3 1.7.3 2.4.8.4.3.5.9.8 1.2.4.4 1.4.1 2.2.4.8.3 1.6 1.2 3.9 1.2s3.1-.9 3.9-1.2c.8-.3 1.8 0 2.2-.4.3-.3.4-.9.8-1.2.7-.5 1.7-.5 2.4-.8.5-.2.5-.8.1-.9-.6-.2-1.4-.5-2.1-1-1.5-1.1-2.4-2.8-2.6-4.7.2-.3.8-.6 1.2-.8.8-.4 1.5-1.1 1.4-1.6-.1-.4-.6-.2-1.1 0-.8.4-1.6.6-2.1.3.1-.7.2-1.4.2-2.2 0-2.6-1.5-4.6-4.3-4.6Z" />,
  threads: <text x="3" y="19" fill="currentColor" fontSize="19" fontWeight="600" fontFamily="Arial, sans-serif">@</text>,
};

export function TopbarSocialIcon({ platform, className }: { platform: TopbarSocialPlatform; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      {icons[platform]}
    </svg>
  );
}