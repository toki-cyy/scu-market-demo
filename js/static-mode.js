/*
 * 静态演示版「本地后端」
 * ------------------------------------------------------------------
 * 这个文件只在 GitHub Pages 静态演示版里加载，作用是把所有 /api/* 请求
 * 拦截下来，用 localStorage 里的数据在浏览器内实现同样的接口，返回同样形状的 JSON。
 *
 * 为什么要这么做：原来的项目是 Node + SQLite 真后端，部署到 GitHub Pages 这种
 * 纯静态托管上没有服务端进程。为了让人点开链接就能完整走完流程（登录、发布、
 * 求购、私信、审核），这里把服务端逻辑搬到浏览器里跑。
 *
 * 数据保存在 localStorage 的 scu_market_db_v2 里，清空浏览器数据即恢复初始演示数据。
 */
(function () {
    'use strict';
    if (window.__STATIC_MODE__) { return; }
    window.__STATIC_MODE__ = true;

    var DB_KEY = 'scu_market_db_v2';
    var UID_KEY = 'scu_market_uid_v2';
    var SEED = window.__SEED_DB__ || { users: [], goods: [], wants: [], tags: [], sessions: [], campuses: [], categories: [] };

    // 演示账号的密码（与 README、登录页提示一致）
    var DEMO_PASSWORDS = {
        '2026000000001': 'ScuAdmin2026!',
        '2026131400001': 'ScuStudent2026!'
    };
    for (var d = 2; d <= 11; d++) {
        DEMO_PASSWORDS['202613140000' + (d < 10 ? '0' + d : d)] = 'ScuDemo2026!';
    }

    /* ---------------------------------------------------------------- 存储 */

    function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

    function blankDb() {
        var db = clone(SEED);
        db.users = db.users || [];
        db.goods = db.goods || [];
        db.wants = db.wants || [];
        db.tags = db.tags || [];
        db.sessions = db.sessions || [];
        db.seq = {
            goods: maxId(db.goods),
            wants: maxId(db.wants),
            tags: maxId(db.tags),
            session: maxId(db.sessions),
            message: maxMessageId(db.sessions),
            user: maxId(db.users)
        };
        return db;
    }

    function maxId(list) {
        var m = 0;
        (list || []).forEach(function (item) { if (Number(item.id) > m) { m = Number(item.id); } });
        return m;
    }

    function maxMessageId(sessions) {
        var m = 0;
        (sessions || []).forEach(function (s) {
            (s.messages || []).forEach(function (msg) { if (Number(msg.id) > m) { m = Number(msg.id); } });
        });
        return m;
    }

    var cache = null;
    function db() {
        if (cache) { return cache; }
        var raw = null;
        try { raw = localStorage.getItem(DB_KEY); } catch (e) { raw = null; }
        if (raw) {
            try { cache = JSON.parse(raw); } catch (e) { cache = null; }
        }
        if (!cache || !cache.goods) { cache = blankDb(); save(); }
        return cache;
    }

    function save() {
        try {
            localStorage.setItem(DB_KEY, JSON.stringify(cache));
        } catch (e) {
            // 容量爆了（多半是自己传了太大的图）：退回只保留文字数据
            try {
                var slim = clone(cache);
                slim.goods.forEach(function (g) {
                    if (String(g.img || '').indexOf('data:') === 0) { g.img = 'images/box.jpg'; }
                });
                cache = slim;
                localStorage.setItem(DB_KEY, JSON.stringify(cache));
            } catch (e2) { /* 实在存不下就只留在内存里 */ }
        }
    }

    function uid() {
        try { var v = localStorage.getItem(UID_KEY); return v ? Number(v) : null; } catch (e) { return null; }
    }
    function setUid(v) {
        try { v ? localStorage.setItem(UID_KEY, String(v)) : localStorage.removeItem(UID_KEY); } catch (e) { /* ignore */ }
    }

    function currentUser() {
        var id = uid();
        if (!id) { return null; }
        var u = db().users.filter(function (x) { return x.id === id; })[0];
        if (!u) { setUid(null); return null; }
        return { id: u.id, studentId: u.studentId, name: u.name, role: u.role, campus: u.campus, major: u.major || '校园用户' };
    }

    /* ---------------------------------------------------------------- 工具 */

    function pad(n) { return n < 10 ? '0' + n : String(n); }
    function stamp(date) {
        var d = date || new Date();
        return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }
    function iso() { return new Date().toISOString(); }

    function grams(text) {
        var s = String(text || '').toLowerCase().replace(/[^\u4e00-\u9fa5a-z0-9]+/g, ' ').trim();
        var set = {};
        if (!s) { return set; }
        s.split(/\s+/).forEach(function (word) {
            if (!word) { return; }
            set[word] = 1;
            for (var i = 0; i < word.length - 1; i++) { set[word.substr(i, 2)] = 1; }
        });
        return set;
    }

    function overlap(aText, bText) {
        var a = grams(aText), b = grams(bText);
        var ka = Object.keys(a), kb = Object.keys(b);
        if (!ka.length || !kb.length) { return 0; }
        var hit = 0;
        ka.forEach(function (k) { if (b[k]) { hit++; } });
        var union = ka.length + kb.length - hit;
        return union ? hit / union : 0;
    }

    var TAG_DICT = ['教材', '英语', '四级', '六级', '考研', '数学', '概率论', '高等数学', '专业课', '笔记',
        '数码', '鼠标', '键盘', '耳机', '手机', '相机', '显示器', '电脑', '充电', '硬盘', 'U盘',
        '宿舍', '台灯', '水壶', '风扇', '床品', '收纳', '衣架', '插座', '插排',
        '运动', '篮球', '羽毛球', '自行车', '健身', '滑板', '球拍',
        '吉他', '乐器', '音响', '音箱', '尤克里里', '键盘乐器',
        '服饰', '鞋', '包', '行李箱', '外套', '帽子',
        '自提', '全新', '九成新', '八成新', '七成新', '毕业', '闲置'];

    function extractTags(payload) {
        var text = [payload.name, payload.description, payload.tag, payload.cate].join(' ');
        var picked = [];
        TAG_DICT.forEach(function (word) {
            if (text.indexOf(word) >= 0 && picked.indexOf(word) < 0) { picked.push(word); }
        });
        if (payload.cate && picked.indexOf(payload.cate) < 0) { picked.push(payload.cate); }
        String(payload.tag || '').split(/[,，\s]+/).forEach(function (t) {
            t = t.trim();
            if (t && picked.indexOf(t) < 0) { picked.push(t); }
        });
        return picked.slice(0, 6);
    }

    function scoreGoods(payload, goods) {
        var self = [payload.name, payload.description, payload.tag, payload.cate].join(' ');
        var other = [goods.name, goods.description, goods.tag, goods.cate].join(' ');
        var score = Math.round(overlap(self, other) * 100);
        if (payload.cate && payload.cate === goods.cate) { score += 12; }
        if (goods.status !== '在售') { score -= 40; }
        return Math.max(0, Math.min(99, score));
    }

    function topMatches(payload, limit) {
        return db().goods
            .map(function (g) { return { g: g, score: scoreGoods(payload, g) }; })
            .filter(function (row) { return row.score >= 12; })
            .sort(function (a, b) { return b.score - a.score; })
            .slice(0, limit || 3)
            .map(function (row) {
                return {
                    goodsId: row.g.id,
                    name: row.g.name,
                    price: row.g.price,
                    old: row.g.old,
                    img: row.g.img,
                    tag: row.g.tag,
                    score: row.score,
                    source: 'local'
                };
            });
    }

    function topWantedFor(goods) {
        var best = null;
        db().wants.forEach(function (w) {
            var score = Math.round(overlap(
                [goods.name, goods.description, goods.tag, goods.cate].join(' '),
                [w.name, w.description, w.tag, w.cate].join(' ')
            ) * 100);
            if (w.cate && w.cate === goods.cate) { score += 12; }
            if (!best || score > best.score) { best = { item: w, score: Math.min(99, score), source: 'local' }; }
        });
        if (best && best.score >= 15) { return best; }
        return null;
    }

    function statsOf(dbx) {
        var today = new Date();
        var todayKey = pad(today.getMonth() + 1) + '-' + pad(today.getDate());
        return {
            onSale: dbx.goods.filter(function (g) { return g.status === '在售'; }).length,
            pending: dbx.goods.filter(function (g) { return g.status === '待审核'; }).length,
            wants: dbx.wants.length,
            tags: dbx.tags.length,
            users: dbx.users.length,
            today: dbx.goods.filter(function (g) { return String(g.time || '').indexOf(todayKey) === 0; }).length
        };
    }

    function publicSession(s, viewerId) {
        return {
            id: s.id,
            name: s.name,
            last: s.last,
            ownerId: s.ownerId,
            peerId: s.peerId,
            peerName: s.peerName,
            messages: (s.messages || []).map(function (m) { return clone(m); })
        };
    }

    /* ---------------------------------------------------------------- 响应 */

    function json(data, status) {
        return new Response(JSON.stringify(data), {
            status: status || 200,
            headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
    }
    function fail(message, status) { return json({ ok: false, error: message }, status || 400); }

    function parseBody(init) {
        if (!init || !init.body) { return {}; }
        try { return JSON.parse(init.body); } catch (e) { return {}; }
    }

    /* ---------------------------------------------------------------- 业务 */

    function handleBootstrap() {
        var me = currentUser();
        var d = db();
        return json({
            ok: true,
            user: me,
            goods: d.goods.map(clone),
            wants: d.wants.map(clone),
            tags: d.tags.map(clone),
            sessions: me ? d.sessions.filter(function (s) { return s.ownerId === me.id; }).map(function (s) { return publicSession(s, me.id); }) : [],
            campuses: d.campuses && d.campuses.length ? d.campuses : ['江安', '望江', '华西', '眉山'],
            categories: d.categories && d.categories.length ? d.categories : ['教材书籍', '数码电子', '宿舍生活', '运动器材', '乐器音响', '服饰箱包'],
            stats: statsOf(d),
            similarity: { configured: false, transport: 'local', model: '本地语义降级' },
            ai: { configured: false, transport: 'local', model: '本地模板降级' }
        });
    }

    function handleLogin(body) {
        var d = db();
        var studentId = String(body.studentId || '').trim();
        var password = String(body.password || '');
        var user = d.users.filter(function (u) { return u.studentId === studentId; })[0];
        if (!user) { return fail('学号不存在，请先注册', 401); }
        var expected = user.password || DEMO_PASSWORDS[studentId];
        if (expected && expected !== password) { return fail('密码不正确', 401); }
        setUid(user.id);
        return json({ ok: true, user: { id: user.id, studentId: user.studentId, name: user.name, role: user.role, campus: user.campus, major: user.major || '校园用户' } });
    }

    function handleRegister(body) {
        var d = db();
        var studentId = String(body.studentId || '').trim();
        if (!/^\d{13}$/.test(studentId)) { return fail('学号必须是 13 位数字'); }
        if (d.users.some(function (u) { return u.studentId === studentId; })) { return fail('这个学号已经注册过了'); }
        if (String(body.password || '').length < 6) { return fail('密码至少 6 位'); }
        var user = {
            id: ++d.seq.user,
            studentId: studentId,
            name: body.name || ('同学' + studentId.slice(-4)),
            role: 'student',
            campus: body.campus || '江安',
            major: '校园用户',
            email: body.email || (studentId + '@stu.scu.edu.cn'),
            phone: body.phone || '',
            password: String(body.password),
            createdAt: iso()
        };
        d.users.push(user);
        save();
        setUid(user.id);
        return json({ ok: true, user: { id: user.id, studentId: user.studentId, name: user.name, role: user.role, campus: user.campus, major: user.major } });
    }

    function handleGoodsCreate(body) {
        var me = currentUser();
        if (!me) { return fail('请先登录', 401); }
        var name = String(body.name || '').trim();
        if (!name) { return fail('请填写物品名称'); }
        var price = Number(body.price) || 0;
        if (price <= 0) { return fail('请填写合理的价格'); }
        var d = db();
        var goods = {
            id: ++d.seq.goods,
            userId: me.id,
            name: name,
            cate: body.cate || '宿舍生活',
            price: price,
            old: Number(body.oldPrice) || price * 3,
            cond: body.cond || '八成新',
            seller: me.name,
            campus: body.campus || me.campus || '江安',
            dorm: body.location || '校内自提',
            location: body.location || '校内自提',
            description: body.description || '',
            tag: body.tag || '',
            img: body.img || 'images/box.jpg',
            view: 0,
            want: 0,
            status: '待审核',
            aiScore: null,
            aiSource: 'local',
            time: stamp(),
            tradeDeadline: body.tradeDeadline || null,
            audioUrl: null,
            createdAt: iso(),
            updatedAt: iso()
        };
        var match = topWantedFor(goods);
        if (match) { goods.aiScore = match.score; }
        d.goods.unshift(goods);
        save();
        return json({ ok: true, goods: goods, match: match });
    }

    function handleGoodsDetail(id) {
        var me = currentUser();
        var d = db();
        var goods = d.goods.filter(function (g) { return String(g.id) === String(id); })[0];
        if (!goods) { return fail('商品不存在或已下架', 404); }
        if (goods.status === '待审核' && (!me || (me.id !== goods.userId && me.role !== 'admin'))) {
            return fail('这件闲置还在审核中，暂时看不到', 404);
        }
        var others = d.goods.filter(function (g) {
            return g.userId === goods.userId && g.id !== goods.id && g.status === '在售';
        }).slice(0, 4).map(clone);
        return json({ ok: true, goods: clone(goods), others: others });
    }

    function handleSessionOpen(body) {
        var me = currentUser();
        if (!me) { return fail('请先登录后再联系卖家', 401); }
        var peerId = Number(body.peerId);
        if (!peerId) { return fail('缺少卖家信息，无法建立会话'); }
        if (peerId === me.id) { return fail('这是你自己发布的闲置'); }
        var d = db();
        var peer = d.users.filter(function (u) { return u.id === peerId; })[0];
        var peerName = body.peerName || (peer && peer.name) || '同学';
        var topic = String(body.topic || '').trim();
        var existing = d.sessions.filter(function (s) { return s.ownerId === me.id && s.peerId === peerId; })[0];
        var greeting = topic ? '我想问一下：' + topic : '你好，我在集市上看到你的东西，想聊两句。';
        var shortTopic = String(topic).replace(/\s+/g, ' ').trim();
        if (shortTopic.length > 11) {
            var cut = shortTopic.slice(0, 11);
            var sp = cut.lastIndexOf(' ');
            if (sp >= 6) { cut = cut.slice(0, sp); }
            shortTopic = cut.replace(/[\s·,，、]+$/, '');
        }
        var label = shortTopic ? peerName + ' · ' + shortTopic : '与 ' + peerName + ' 的私信';
        if (existing) {
            existing.name = label;
            if (topic && !(existing.messages || []).some(function (m) { return m.text === greeting; })) {
                existing.messages = existing.messages || [];
                existing.messages.push({ id: ++d.seq.message, who: 'me', sender: 'me', text: greeting, createdAt: iso() });
                existing.last = greeting;
            }
            save();
            return json({ ok: true, session: publicSession(existing, me.id), existed: true });
        }
        var session = {
            id: ++d.seq.session,
            ownerId: me.id,
            peerId: peerId,
            peerName: peerName,
            name: label,
            last: greeting,
            messages: [{ id: ++d.seq.message, who: 'me', sender: 'me', text: greeting, createdAt: iso() }]
        };
        d.sessions.push(session);
        save();
        return json({ ok: true, session: publicSession(session, me.id), existed: false });
    }

    function handleMessages(sessionId, body, method) {
        var me = currentUser();
        if (!me) { return fail('请先登录', 401); }
        var d = db();
        var session = d.sessions.filter(function (s) { return String(s.id) === String(sessionId) && s.ownerId === me.id; })[0];
        if (!session) { return fail('会话不存在', 404); }
        if (method === 'GET') {
            return json({ ok: true, messages: (session.messages || []).map(clone), session: publicSession(session, me.id) });
        }
        var text = String((body && body.text) || '').trim();
        if (!text) { return fail('说点什么再发出去'); }
        var message = { id: ++d.seq.message, who: 'me', sender: 'me', text: text, createdAt: iso() };
        session.messages = session.messages || [];
        session.messages.push(message);
        session.last = text;
        save();
        return json({ ok: true, message: message });
    }

    function handleWantCreate(body) {
        var me = currentUser();
        if (!me) { return fail('请先登录', 401); }
        var name = String(body.name || '').trim();
        if (!name) { return fail('请填写想要的物品'); }
        var budget = Number(body.budget) || 0;
        if (budget <= 0) { return fail('请填写心理预算'); }
        var d = db();
        var want = {
            id: ++d.seq.wants,
            userId: me.id,
            name: name,
            cate: body.cate || '教材书籍',
            budget: budget,
            tag: body.tag || '',
            user: me.name,
            time: body.time || body.expectedTime || '本周内',
            state: '匹配中',
            description: body.description || '',
            aiScore: null,
            aiSource: 'local',
            timeLabel: stamp(),
            createdAt: iso()
        };
        var matches = topMatches({ name: want.name, description: want.description, tag: want.tag, cate: want.cate }, 3);
        if (matches.length) {
            want.aiScore = matches[0].score;
            want.state = '已匹配 ' + matches.length + ' 件';
        }
        d.wants.unshift(want);
        save();
        return json({ ok: true, want: want, matches: matches.map(function (m) {
            var item = d.goods.filter(function (g) { return g.id === m.goodsId; })[0];
            return { item: item ? clone(item) : null, score: m.score, source: 'local' };
        }) });
    }

    function handleAiAnalyze(body) {
        var name = String(body.name || '').trim();
        var desc = String(body.description || '').trim();
        if (!name && desc.length < 4) { return fail('先写物品名称或描述，AI 才有东西可读'); }
        var tags = extractTags(body);
        var matches = topMatches(body, 3);
        var summary = (body.cond ? body.cond + '的' : '') + (name || desc.slice(0, 12)) +
            (tags.length ? '，关键词：' + tags.slice(0, 2).join('、') : '') + '，支持校内当面交易';
        return json({
            ok: true,
            tags: tags,
            summary: summary,
            source: 'local',
            model: '本地语义降级',
            matches: matches,
            similarity: { configured: false, transport: 'local', model: '本地语义降级' }
        });
    }

    function handleAiDescribe(body) {
        var name = String(body.name || '').trim();
        if (!name) { return fail('请先填写物品名称，AI 才知道要写什么'); }
        var price = Number(body.price) || 0;
        var old = Number(body.oldPrice) || 0;
        var text = (body.cond ? body.cond + '的' : '') + name +
            (price ? '，现价 ' + price + ' 元' : '') +
            (old && old > price ? '，原价 ' + old + ' 元' : '') +
            (body.campus ? '，支持' + body.campus + '当面验货' : '，支持校内自提') +
            '，有意向的同学可以直接私信我。';
        return json({ ok: true, text: text, source: 'local', model: '本地模板降级' });
    }

    function handleRecommendations() {
        var d = db();
        var want = d.wants[0];
        if (!want) { return json({ ok: true, reference: null, matches: [] }); }
        return json({
            ok: true,
            reference: clone(want),
            matches: topMatches({ name: want.name, description: want.description, tag: want.tag, cate: want.cate }, 4)
        });
    }

    function handleAdminUsers() {
        var me = currentUser();
        if (!me || me.role !== 'admin') { return fail('需要管理员权限', 403); }
        var users = db().users.map(function (u) {
            return {
                id: u.id, studentId: u.studentId, name: u.name, role: u.role,
                campus: u.campus, major: u.major || '校园用户',
                email: u.email || '', phone: u.phone || '', createdAt: u.createdAt || iso()
            };
        }).sort(function (a, b) { return b.id - a.id; });
        return json({ ok: true, users: users });
    }

    function handleReview(id, nextStatus) {
        var me = currentUser();
        if (!me || me.role !== 'admin') { return fail('需要管理员权限', 403); }
        var d = db();
        var goods = d.goods.filter(function (g) { return String(g.id) === String(id); })[0];
        if (!goods) { return fail('商品不存在', 404); }
        goods.status = nextStatus;
        goods.updatedAt = iso();
        save();
        return json({ ok: true, goods: clone(goods) });
    }

    function handleTags(method, segments, body) {
        var me = currentUser();
        if (!me || me.role !== 'admin') { return fail('需要管理员权限', 403); }
        var d = db();
        if (method === 'POST') {
            var name = String(body.name || '').trim();
            if (!name) { return fail('请填写标签名'); }
            if (d.tags.some(function (t) { return t.name === name; })) { return fail('标签已存在'); }
            var tag = { id: ++d.seq.tags, name: name, cate: body.cate || '宿舍生活', weight: 50, use: 0, week: 0, on: true };
            d.tags.push(tag);
            save();
            return json({ ok: true, tag: tag });
        }
        var id = segments[0];
        var target = d.tags.filter(function (t) { return String(t.id) === String(id); })[0];
        if (!target) { return fail('标签不存在', 404); }
        if (method === 'PATCH') {
            if (body.name) { target.name = body.name; }
            if (body.cate) { target.cate = body.cate; }
            if (typeof body.on === 'boolean') { target.on = body.on; }
            if (body.weight != null) { target.weight = Number(body.weight) || target.weight; }
            save();
            return json({ ok: true, tag: target });
        }
        if (method === 'DELETE') {
            d.tags = d.tags.filter(function (t) { return String(t.id) !== String(id); });
            save();
            return json({ ok: true });
        }
        return fail('不支持的操作', 405);
    }

    function handleCaptcha() {
        var code = String(Math.floor(1000 + Math.random() * 9000));
        window.__CAPTCHA_CODE__ = code;
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="44">' +
            '<rect width="120" height="44" fill="#f4f1ec"/>' +
            '<text x="14" y="31" font-family="monospace" font-size="26" fill="#8b1f2d" letter-spacing="6">' + code + '</text>' +
            '<path d="M4 30 Q40 12 70 26 T116 18" stroke="#b9a48a" fill="none" stroke-width="1.4"/>' +
            '</svg>';
        return json({
            ok: true,
            image: 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg))),
            challengeId: 'local-' + Date.now()
        });
    }

    /* ---------------------------------------------------------------- 路由 */

    function route(pathname, method, init) {
        var seg = pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
        var head = seg[0] || '';
        var body = parseBody(init);

        if (head === 'bootstrap' && method === 'GET') { return handleBootstrap(); }
        if (head === 'health') { return json({ ok: true, service: '校园二手集市 · 静态演示版', time: iso(), mode: 'static' }); }

        if (head === 'auth') {
            var action = seg[1] || '';
            if (action === 'login' && method === 'POST') { return handleLogin(body); }
            if (action === 'register' && method === 'POST') { return handleRegister(body); }
            if (action === 'logout') { setUid(null); return json({ ok: true }); }
            if (action === 'captcha') { return handleCaptcha(); }
            if (action === 'password-reset') {
                if (seg[2] === 'request') {
                    if (body.captchaAnswer && window.__CAPTCHA_CODE__ && String(body.captchaAnswer) !== String(window.__CAPTCHA_CODE__)) {
                        return fail('验证码不正确');
                    }
                    return json({ ok: true, message: '演示版不发送邮件或短信，重置码固定为 888888' });
                }
                if (seg[2] === 'confirm') {
                    if (String(body.code) !== '888888') { return fail('重置码不正确（演示版固定 888888）'); }
                    var target = db().users.filter(function (u) { return u.studentId === body.studentId; })[0];
                    if (target) { target.password = String(body.newPassword || ''); save(); }
                    return json({ ok: true });
                }
            }
            return fail('接口不存在', 404);
        }

        if (head === 'goods') {
            if (seg.length === 1 && method === 'POST') { return handleGoodsCreate(body); }
            if (seg.length === 2 && method === 'GET') { return handleGoodsDetail(seg[1]); }
            if (seg.length === 3 && method === 'PATCH') {
                if (seg[2] === 'approve') { return handleReview(seg[1], '在售'); }
                if (seg[2] === 'reject') { return handleReview(seg[1], '已驳回'); }
            }
            return fail('接口不存在', 404);
        }

        if (head === 'wants') {
            if (seg.length === 1 && method === 'POST') { return handleWantCreate(body); }
            if (seg.length === 1 && method === 'GET') { return json({ ok: true, wants: db().wants.map(clone) }); }
            if (seg.length === 2 && method === 'DELETE') {
                var me = currentUser();
                var d = db();
                var want = d.wants.filter(function (w) { return String(w.id) === String(seg[1]); })[0];
                if (!want) { return fail('求购不存在', 404); }
                if (!me || (me.id !== want.userId && me.role !== 'admin')) { return fail('只能删除自己发布的求购', 403); }
                d.wants = d.wants.filter(function (w) { return String(w.id) !== String(seg[1]); });
                save();
                return json({ ok: true });
            }
            if (seg[1] === 'form' && method === 'POST') {
                var formBody = formBodyToObject(init);
                return handleWantCreate(formBody);
            }
            return fail('接口不存在', 404);
        }

        if (head === 'sessions') {
            if (seg.length === 1 && method === 'POST') { return handleSessionOpen(body); }
            if (seg.length === 3 && seg[2] === 'messages') { return handleMessages(seg[1], body, method); }
            return fail('接口不存在', 404);
        }

        if (head === 'ai') {
            if (seg[1] === 'analyze') { return handleAiAnalyze(body); }
            if (seg[1] === 'describe') { return handleAiDescribe(body); }
            return fail('接口不存在', 404);
        }

        if (head === 'recommendations') { return handleRecommendations(); }

        if (head === 'admin' && seg[1] === 'users') { return handleAdminUsers(); }

        if (head === 'tags') {
            return handleTags(method, seg.slice(1), body);
        }

        if (head === 'uploads' && method === 'POST') {
            return handleUpload(body);
        }

        if (head === 'weather') {
            return json({ ok: true, city: '成都', temp: 16, text: '多云', source: 'static-demo' });
        }

        return fail('接口不存在（静态演示版）', 404);
    }

    function handleUpload(body) {
        var me = currentUser();
        if (!me) { return fail('请先登录', 401); }
        var dataUrl = String(body.data || '');
        if (dataUrl.indexOf('data:image/') !== 0) { return fail('请上传图片文件'); }
        if (dataUrl.length > 2.6 * 1024 * 1024) {
            return fail('图片太大了（演示版限制约 2MB），换一张小一点的');
        }
        return json({ ok: true, url: dataUrl, size: Math.round(dataUrl.length * 0.75) });
    }

    function formBodyToObject(init) {
        var raw = (init && init.body) || '';
        var out = {};
        raw.split('&').forEach(function (pair) {
            if (!pair) { return; }
            var kv = pair.split('=');
            out[decodeURIComponent(kv[0])] = decodeURIComponent((kv[1] || '').replace(/\+/g, ' '));
        });
        return out;
    }

    /* ---------------------------------------------------------------- 拦截 */

    var realFetch = window.fetch ? window.fetch.bind(window) : null;

    window.fetch = function (input, init) {
        var url;
        try { url = new URL(typeof input === 'string' ? input : input.url, location.href); }
        catch (e) { return realFetch ? realFetch(input, init) : Promise.reject(e); }

        if (url.pathname.indexOf('/api/') === 0) {
            var method = String((init && init.method) || (typeof input === 'object' && input.method) || 'GET').toUpperCase();
            var response;
            try {
                response = route(url.pathname, method, init || {});
            } catch (error) {
                response = fail('本地数据处理出错：' + (error && error.message ? error.message : error), 500);
            }
            return Promise.resolve(response);
        }
        return realFetch ? realFetch(input, init) : Promise.reject(new Error('no fetch'));
    };

    /* ---------------------------------------------------------------- 原生表单 */

    // 求购页用的是纯 HTML 表单（method=post action=/api/wants/form），
    // 静态托管没有服务端接收，这里拦住提交、就地写进 localStorage，再跳回本页。
    document.addEventListener('submit', function (event) {
        var form = event.target;
        if (!form || !form.getAttribute) { return; }
        var action = form.getAttribute('action') || '';
        if (action.indexOf('/api/') !== 0) { return; }
        event.preventDefault();
        var fd = new FormData(form);
        var payload = {};
        fd.forEach(function (value, key) { payload[key] = value; });
        var isWant = action.indexOf('/api/wants/form') === 0;
        if (isWant) {
            handleWantCreate(payload);
        }
        var params = new URLSearchParams();
        params.set('formName', payload.name || '');
        params.set('formTag', payload.tag || '');
        location.href = 'want.html?formOk=' + encodeURIComponent('发布成功') + '&' + params.toString();
    }, true);
})();
