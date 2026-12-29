import type { Card, CategoryCode, Term } from '../../navigation/data'

// Published SFW examples from the development directory, fixed for visual comparisons.
function site(public_id: string, domain: string, logo: string, primary_category: CategoryCode, tags: string[],
  zh: string, en: string, zhSummary: string, enSummary: string): Card {
  return {
    public_id, slug: domain.replaceAll('.', '-'), visit_url: 'https://' + domain + '/',
    logo_url: 'https://assets-dev.gofurry.com/sites/logos/' + logo + '.webp',
    primary_category, tags, operating_status: 'active', first_published_at: '2026-11-21',
    localizations: [{ locale: 'zh', name: zh, summary: zhSummary }, { locale: 'en', name: en, summary: enSummary }],
  }
}

export const sites = [
  site('fr6fz5gwy9fxpvey', 'furryguides.com', 'c3f14a70edf4e690beb4316cbf8dbf49263f7584f6d06854b0a44140af6d3f8f',
    'knowledge', ['directory', 'tutorial'], 'FurryGuides', 'FurryGuides',
    '面向兽迷社区的实用指南，收集兽聚信息、兽装护理教程和创作者目录。', 'Community guides to conventions, fursuit care, tools and creator directories.'),
  site('vxsgd7e6jeg3rq82', 'infurnity.com', '2945ba65d7dbfe37a224af8958201ee04397879f72a685bf7393bede42ce375e',
    'events', ['convention'], '兽无限', 'Infurnity',
    '始于 2015 年的台湾兽聚，超过三分之一的参加者来自世界各地。', 'A Taiwanese furry convention welcoming visitors from around the world since 2015.'),
  site('x3dncq9hha6zsy1e', 'flypaws.cn', '6c565e7314b32a0ab762832e9df7c0e8e75af9e61bfea345904de5a640eb3087',
    'marketplace', ['fursuit', 'portfolio'], '飞兽爪屋', 'FlyPaws',
    '广州的全职兽装制作工作室，擅长结合不同风格的兽装头部设计。', 'A Guangzhou studio specializing in custom fursuit heads that blend different styles.'),
  site('wh3xpnfkybmd11rf', 'pawprintprototyping.org', '180ad82610a7fbc43b6f1327952afbef18ea4749f891f955ef629262aca3d946',
    'community', ['wiki'], 'Pawprint Prototyping', 'Pawprint Prototyping',
    '美国非营利创客社区，分享电子制作、3D 打印与机械加工的设备和经验。', 'A nonprofit hackerspace for electronics, 3D printing, machining and computing.'),
  site('x4yjt3620d0h3zp8', 'anthrocon.org', '6595992bf8c2c8048398bb53478d65849e47fc32c0ee26d6bc2e421304880634',
    'events', ['convention'], 'Anthrocon', 'Anthrocon',
    '每年夏季在匹兹堡举办的兽迷展会，汇聚艺术家、动画师、作家和服装制作者。', 'An annual summer convention in Pittsburgh for artists, animators, writers and makers.'),
  site('2xze37qaw9mv1wtc', 'furrywritersguild.com', '3f9bd710b060ea26a099bdee00666393d47c48b4ad0dbabea369f587fc413e52',
    'literature', ['directory'], '兽人写作者公会', 'Furry Writers’ Guild',
    '为兽人文学创作者提供写作指导与交流机会，推介优秀的拟人化小说。', 'Writing resources, advice and a platform for showcasing new anthropomorphic fiction.'),
]

export const tags: Term[] = [
  { code: 'directory', zh: '目录', en: 'Directory' },
  { code: 'tutorial', zh: '教程', en: 'Tutorials' },
  { code: 'convention', zh: '兽聚', en: 'Convention' },
  { code: 'fursuit', zh: '兽装', en: 'Fursuits' },
  { code: 'portfolio', zh: '作品集', en: 'Portfolio' },
  { code: 'wiki', zh: '百科', en: 'Wiki' },
]
