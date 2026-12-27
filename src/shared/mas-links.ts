const MAS_PUBLIC_ORIGIN = "https://malawian-app-store-j6pm.vercel.app";

function resourcePath(value: string): string {
  return encodeURIComponent(value.trim());
}

export function masAppUrl(listingId: string): string {
  return `${MAS_PUBLIC_ORIGIN}/apps/${resourcePath(listingId)}`;
}

export function masDeveloperUrl(developerId: string): string {
  return `${MAS_PUBLIC_ORIGIN}/developers/${resourcePath(developerId)}`;
}

export function masSocialPostUrl(postId: string): string {
  return `${MAS_PUBLIC_ORIGIN}/console/social-post/${resourcePath(postId)}`;
}
