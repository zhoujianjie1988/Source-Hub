const PLATFORM_PROFILES = [
  {
    slug: 'douyin-open-cli',
    domain: 'video',
    keywords: ['抖音', 'douyin', '短视频', '口播', '抖音收藏', '我的视频', '字幕解析'],
    caveatChecks: [
      {
        pattern: /(全站搜索|搜索抖音|搜抖音|搜他人|别人收藏|他人收藏|全网抖音)/i,
        severity: 'blindspot',
        note: 'douyin-open-cli v1.0.12 已移除全站 search 命令组，且他人收藏会触发 err_no=28001007，仅支持本人公开视频与收藏列表。'
      }
    ],
    frictionScore: 2
  },
  {
    slug: 'xiaohongshu-cli',
    domain: 'social',
    keywords: ['小红书', 'xhs', 'xiaohongshu', '种草', '笔记', '探店', '图文评测', '小红书评论', '口碑', '避坑'],
    caveatChecks: [
      {
        pattern: /(批量爬取|高并发|大规模采集|自动发帖|点赞|评论发布)/i,
        severity: 'gated',
        note: 'xiaohongshu-cli 存在严格风控（300012/HTTP 406）需串行限频；写操作默认门禁拦截，须主人显式确认。'
      }
    ],
    frictionScore: 3
  },
  {
    slug: 'deepxiv',
    domain: 'academic',
    keywords: ['arxiv', 'biorxiv', 'medrxiv', 'pmc', 'deepxiv', '论文', '文献', '预印本', '学术', '顶会', '期刊', 'paper', 'preprint', '摘要', '章节'],
    caveatChecks: [
      {
        pattern: /(\bask\b|rag问答|对话问答)/i,
        severity: 'blindspot',
        note: 'deepxiv 自动免费令牌调用 ask 可能返回 403，推荐渐进式使用 search -> paper --brief/--head -> --section。'
      }
    ],
    frictionScore: 0
  },
  {
    slug: 'zhihu-cli',
    domain: 'qa',
    keywords: ['知乎', 'zhihu', '问答', '高赞回答', '热榜', '专栏', '知乎讨论', '经验帖'],
    caveatChecks: [
      {
        pattern: /(上传知识库|knowledge upload|发文章|评论发布)/i,
        severity: 'gated',
        note: '知乎 CLI 写操作（knowledge upload / http request）属于确认门禁范围；检索摘要不等同于全文，需追读 answer 原文。'
      }
    ],
    frictionScore: 1
  },
  {
    slug: 'github-cli',
    domain: 'code',
    keywords: ['github', 'gh', 'repo', 'repository', 'issue', 'issues', 'pr', 'pull request', 'commit', 'release', '开源', '代码仓库', '源码', '仓库'],
    caveatChecks: [
      {
        pattern: /(创建issue|提pr|合并pr|推代码|修改仓库|删除)/i,
        severity: 'gated',
        note: 'GitHub CLI 仅开放只读检索；创建/修改 Issue、PR 或仓库状态属于写操作，须主人确认。'
      }
    ],
    frictionScore: 0
  },
  {
    slug: 'bilibili-cli',
    domain: 'video',
    keywords: ['bilibili', 'bili', 'b站', '哔哩哔哩', 'up主', '弹幕', '教程视频', '视频字幕', 'ai总结', '番剧', '视频排行'],
    caveatChecks: [
      {
        pattern: /(字幕|ai总结|收藏夹|动态|关注列表)/i,
        severity: 'auth_note',
        note: 'B站热门/排行/基础搜索免登录即可用；读取字幕(--subtitle)、AI总结(--ai)与收藏夹需有效 Cookie 凭据。'
      }
    ],
    frictionScore: 1
  }
];

const GENERAL_WEB_PATTERNS = [
  /^(今天|现在|当前)?(天气|气温|汇率|股价|日期|时间|节日)/,
  /(是什么意思|怎么读|英文翻译|缩写是什么|官网地址|发布日期|版本号是多少)/,
  /\b(weather|exchange rate|what is|define|release date|official website)\b/i
];

const DEEP_VERTICAL_SIGNAL =
  /(抖音|douyin|小红书|xhs|xiaohongshu|arxiv|biorxiv|medrxiv|pmc|deepxiv|论文|文献|预印本|知乎|zhihu|github|\bgh\b|issue|pull request|仓库|开源代码|b站|bilibili|哔哩哔哩|字幕|评论区|高赞|收藏夹|热榜)/i;

function tokenize(text) {
  const lower = String(text || '').toLowerCase();
  const latin = lower.match(/[a-z0-9_-]{2,}/g) || [];
  const cjk = lower.match(/[\u4e00-\u9fff]{2,}/g) || [];
  return Array.from(new Set([...latin, ...cjk]));
}

function authFriction(auth) {
  const a = String(auth || 'none').toLowerCase();
  if (a === 'none' || a === 'public' || a === 'free-token') return 0;
  if (a.includes('oauth') || a.includes('keyring') || a.includes('keychain')) return 1;
  if (a.includes('cookie')) return 2;
  return 1;
}

function evaluateCandidate(demand, card) {
  const lower = String(demand || '').toLowerCase();
  const profile = PLATFORM_PROFILES.find(
    (p) => p.slug === card.slug || p.slug === card.id?.toLowerCase()
  );
  const tokens = tokenize(demand);

  let score = 0;
  const matchedKeywords = [];

  if (profile) {
    for (const kw of profile.keywords) {
      if (lower.includes(kw.toLowerCase())) {
        score += kw.length >= 4 ? 32 : 24;
        matchedKeywords.push(kw);
      }
    }
  }

  const cardFields = [card.slug, card.name, card.domain, card.summary].join(' ').toLowerCase();
  for (const tok of tokens) {
    if (tok.length < 2) continue;
    if (card.slug.toLowerCase().includes(tok) || card.name.toLowerCase().includes(tok)) {
      score += 22;
      if (!matchedKeywords.includes(tok)) matchedKeywords.push(tok);
    } else if (cardFields.includes(tok)) {
      score += 8;
    }
  }

  const caveats = [];
  let hasBlindspot = false;
  if (profile) {
    for (const check of profile.caveatChecks) {
      if (check.pattern.test(demand)) {
        caveats.push(check.note);
        if (check.severity === 'blindspot') hasBlindspot = true;
      }
    }
  }

  const status = String(card.status || 'active').toLowerCase();
  if (status === 'archived') {
    caveats.push('该源当前处于归档状态，不可直接作为主路由。');
    score = Math.min(score, 15);
  } else if (status === 'degraded') {
    caveats.push('该源当前处于降级状态，建议优先核验健康巡检后再调用。');
  }

  let grade = '❌ 不对口';
  if (score >= 28 && status === 'active' && !hasBlindspot) {
    grade = '✅ 直接可用';
  } else if (score >= 16 && status !== 'archived') {
    grade = '⚠️ 可用但有盲区';
  }

  const rationaleParts = [];
  if (matchedKeywords.length > 0) {
    rationaleParts.push(`命中关键词：${matchedKeywords.slice(0, 4).join('、')}`);
  } else {
    rationaleParts.push(`领域为 ${card.domain}，与当前诉求未直接命中`);
  }
  if (caveats.length > 0) {
    rationaleParts.push(caveats[0]);
  }

  return {
    id: card.id,
    slug: card.slug,
    name: card.name,
    domain: card.domain,
    adapter: card.adapter,
    auth: card.auth,
    ops: card.ops,
    status: card.status,
    grade,
    score,
    friction: profile ? profile.frictionScore : authFriction(card.auth),
    matchedKeywords,
    caveats,
    rationale: rationaleParts.join('；')
  };
}

export function routeDemand(demand, { sources = [], blueprints = [] } = {}) {
  const cleanDemand = String(demand || '').trim();
  const hasDeepSignal = DEEP_VERTICAL_SIGNAL.test(cleanDemand);
  const looksGeneralWeb = GENERAL_WEB_PATTERNS.some((re) => re.test(cleanDemand));
  const existing = sources.map((src) => evaluateCandidate(cleanDemand, src));
  existing.sort((a, b) => b.score - a.score || a.friction - b.friction || a.id.localeCompare(b.id));

  const installedSlugs = new Set(sources.map((s) => String(s.slug || '').toLowerCase()));
  const blueprintCandidates = blueprints
    .filter((bp) => !installedSlugs.has(String(bp.slug || '').toLowerCase()))
    .map((bp) => ({ ...evaluateCandidate(cleanDemand, bp), kind: 'blueprint' }))
    .filter((bp) => bp.score >= 16)
    .sort((a, b) => b.score - a.score || a.friction - b.friction || a.id.localeCompare(b.id));

  const usableExisting = existing
    .filter((e) => e.grade !== '❌ 不对口')
    .map((e) => ({ ...e, kind: 'source' }));

  const webSearchSufficient =
    cleanDemand.length > 0 &&
    !hasDeepSignal &&
    (looksGeneralWeb || (usableExisting.length === 0 && blueprintCandidates.length === 0));

  const webOption = {
    kind: 'web_search',
    id: 'BUILTIN-WEB',
    slug: 'builtin-web-search',
    name: '内置 Web Search / 通用网页检索',
    domain: 'general',
    adapter: 'builtin',
    auth: 'none',
    ops: 'read',
    status: 'active',
    grade: '✅ 直接可用',
    score: webSearchSufficient ? 50 : 12,
    friction: 0,
    matchedKeywords: [],
    caveats: [],
    rationale: webSearchSufficient
      ? '属于一次性轻量通用查询，直接使用宿主内置检索即可，无需引入外部 CLI/MCP 源。'
      : '可作为跨站补充兜底，但无法替代垂直平台的结构化深度检索。'
  };

  let primary = null;
  const alternatives = [];

  if (webSearchSufficient && usableExisting.length === 0) {
    primary = webOption;
    if (blueprintCandidates.length > 0) {
      alternatives.push(...blueprintCandidates.slice(0, 2));
    }
  } else if (usableExisting.length > 0) {
    primary = usableExisting[0];
    const pool = [...usableExisting.slice(1), ...blueprintCandidates, webOption];
    for (const item of pool) {
      if (alternatives.length >= 2) break;
      if (item.slug !== primary.slug) alternatives.push(item);
    }
  } else if (blueprintCandidates.length > 0) {
    primary = blueprintCandidates[0];
    const pool = [...blueprintCandidates.slice(1), webOption];
    for (const item of pool) {
      if (alternatives.length >= 2) break;
      if (item.slug !== primary.slug) alternatives.push(item);
    }
  } else {
    primary = webOption;
  }

  let nextStep = '';
  if (primary.kind === 'source') {
    nextStep = `优先复用已纳管源「${primary.name}」（${primary.slug}）：整理四要素只读简报发送给「外源管理」Bot 执行隔离代查，或由只读子 Agent 查阅档案后调用。`;
  } else if (primary.kind === 'blueprint') {
    nextStep = `当前库中尚无直接可用源，建议参考开箱蓝图「${primary.name}」（kit/blueprints/${primary.slug}.md），向「外源管理」Bot 发起新源接入提案（隔离 venv + 独立 Skill 目录）。`;
  } else {
    nextStep = '直接使用宿主内置 Web Search 完成检索即可，无需纳管新外源。';
  }

  return {
    demand: cleanDemand,
    webSearchSufficient,
    existingEvaluation: existing,
    recommendation: {
      primary,
      alternatives
    },
    nextStep
  };
}
