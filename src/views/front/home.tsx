import type { FC } from 'hono/jsx';
import type { HomeAlbumCard, HomePostCard, SiteSettings } from '../../types';
import { formatDotDate, lunarHeading, runningDays } from '../../lib/lunar';
import { moduleName } from '../../lib/settings';

interface HomePageProps {
  settings: SiteSettings;
  posts: HomePostCard[];
  albums: HomeAlbumCard[];
}

export const HomePage: FC<HomePageProps> = ({ settings, posts, albums }) => {
  const [cnYear, cnLunar] = lunarHeading(settings.timezone);
  const epigraphLines = (settings.epigraph || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const days = runningDays(settings.installed_at, settings.timezone);

  return (
    <main class="book-main tex-paper">
      <span class="watermark watermark-tl" aria-hidden="true">立</span>
      <span class="watermark watermark-br" aria-hidden="true">印</span>

      <header class="page-header page-header-home page-layer">
        <div id="lunar-date" class="page-header-title">
          <h2>{cnYear}</h2>
          <p>{cnLunar}</p>
        </div>
        <div class="page-header-seal">
          <span class="seal-bg-text" aria-hidden="true">Home</span>
          <div class="seal-icon hero-seal-lg seal-tilt-home" aria-hidden="true">阅</div>
        </div>
      </header>

      <article class="home-article page-layer">
        <div class="home-epigraph">
          {epigraphLines.map((line) => (
            <p class="epigraph-line font-hand">{line}</p>
          ))}
          <p class="epigraph-sign font-serif">—— 题记</p>
        </div>

        <div class="home-section-head">
          <h3 class="section-title font-serif">最近文字</h3>
          <a href="/posts" class="home-more-link">
            全部{moduleName(settings, 'posts')} <i class="ph ph-arrow-right" aria-hidden="true" />
          </a>
        </div>

        <div class="recent-grid">
          {posts.length === 0 ? (
            <div class="empty-state home-empty font-hand">书页尚空，静待落笔。</div>
          ) : (
            posts.map((post) => (
              <a
                href={`/post/${post.id}`}
                class="recent-card"
                data-pinned={post.is_pinned ? '1' : undefined}
              >
                <div class="card-category">
                  {post.is_pinned ? <span class="tag tag-yellow card-pin-tag">置顶</span> : null}
                  {formatDotDate(post.published_at, settings.timezone)} ·{' '}
                  {post.category_name || moduleName(settings, 'posts')}
                </div>
                <h4>{post.title}</h4>
                <p>{post.excerpt}</p>
              </a>
            ))
          )}
        </div>

        <div class="home-section-head">
          <h3 class="section-title font-serif">近期光影</h3>
          {albums.length > 0 && (
            <a href="/albums" class="home-more-link">
              全部{moduleName(settings, 'albums')}{' '}
              <i class="ph ph-arrow-right" aria-hidden="true" />
            </a>
          )}
        </div>

        {albums.length > 0 ? (
          <div class="recent-grid">
            {albums.map((album) => (
              <a href={`/album/${encodeURIComponent(album.slug)}`} class="recent-card recent-album">
                <div class="recent-album-cover">
                  <img
                    src={album.cover_url || '/images/placeholder.svg'}
                    alt={album.title}
                    loading="lazy"
                    decoding="async"
                  />
                </div>
                <div class="card-category">
                  {album.album_date ? `${album.album_date.replace(/-/g, '.')} · ` : ''}
                  {album.category_name || moduleName(settings, 'albums')} · 共 {album.photo_count} 张
                </div>
                <h4>{album.title}</h4>
                <p>{album.description || album.location}</p>
              </a>
            ))}
          </div>
        ) : (
          <div class="home-album-placeholder">
            <i class="ph ph-aperture" aria-hidden="true" />
            <div class="home-album-placeholder-text">
              <strong class="font-serif">暗房显影中 · 静候光影成册</strong>
              <p class="font-hand">生活相册将于下一阶段接入，届时此处将自动陈列最新胶片与旅途掠影。</p>
            </div>
          </div>
        )}
      </article>

      <footer class="home-uptime page-layer">
        本站已稳定运行 <span class="home-uptime-days">{days}</span> 天
      </footer>
    </main>
  );
};
