# 星光接球

这是一个纯静态小游戏，包含 `index.html`、`style.css`、`script.js` 和 `config.js`。

## 本地运行

```bash
python3 -m http.server 4173
```

打开 `http://localhost:4173/`。

## 开启跨设备共享排行榜

GitHub Pages 只能托管静态文件，不能直接保存所有玩家提交的成绩。项目已提供 `supabase.sql`，用 Supabase 承担用户名注册和排行榜数据存储。

1. 创建一个 Supabase 项目。
2. 在 Supabase SQL Editor 中完整执行 `supabase.sql`。
3. 在 Supabase 项目设置中复制 Project URL 和 anon public key。
4. 把 `config.js` 改成：

```js
window.STARLIGHT_CONFIG = {
  supabaseUrl: '你的 Supabase Project URL',
  supabaseAnonKey: '你的 Supabase anon public key'
};
```

5. 将更新后的 `config.js` 和其他文件一起推送到 GitHub Pages。

如果 `config.js` 为空，游戏仍可运行，但排行榜只保存在当前浏览器中，页面会显示“本机演示榜”。

## 说明

玩家 token 只保存在玩家自己的浏览器中，数据库保存的是 token 的哈希值。用户名由数据库唯一索引约束，不区分大小写。排行榜接口只返回分数最高的 100 名玩家。
