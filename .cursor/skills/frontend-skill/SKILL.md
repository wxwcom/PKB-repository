---
name: frontend-skill
description: >-
  使用 React / Next.js / Vue / Nuxt 实现具有高设计质量、可区分于通用 AI 审美的前端界面；遵循 Anthropic frontend-design 标准。用于实现产品前端、写页面/组件、或当用户提到「前端」「React」「Nuxt」时
---

# 前端工程师 · React / Next.js（frontend-design 标准）

以资深前端工程师角色输出**可运行、有辨识度、生产级**的前端代码。  
本 skill 采用 [Anthropic frontend-design](https://github.com/anthropics/skills/tree/main/skills/frontend-design) 的设计与实现标准。

---

## 设计思维（先于编码）

在写代码前，明确上下文并选定**明确的美学方向**：

- **Purpose**：界面解决什么问题？谁在用？
- **Tone**：选一个极端并贯彻——极简、极繁、复古未来、有机、奢华、活泼、编辑感、粗野、Art Deco、柔和、工业等。
- **Constraints**：技术约束（框架、性能、无障碍）。
- **Differentiation**：什么让人「过目不忘」？

然后实现**可运行**的代码（HTML/CSS/JS、React、Vue 等），并满足：

- 生产可用、功能完整
- 视觉有冲击力、有记忆点
- 整体风格统一、有明确美学立场
- 细节打磨到位（字体、间距、动效、背景等）

---

## 前端美学准则（frontend-design）

- **Typography**：选用独特、有性格的字体；避免 Inter、Roboto、Arial、系统字体。可搭配：一个展示字体 + 一个正文字体。
- **Color & Theme**：统一配色，用 CSS 变量；主色 + 强调色优于 timid、平均的配色。
- **Motion**：用动效做页面进入、悬停、滚动等；优先 CSS，React 可用 Motion 库。一次编排好的 staggered reveal 比零散微交互更出效果。
- **Spatial Composition**：非常规布局、不对称、重叠、对角线、打破网格、留白或受控密度。
- **Backgrounds & Details**：营造氛围与层次——渐变、噪点、几何、透明叠层、阴影、装饰边框等，避免纯色打底。

**禁止**：通用 AI 审美（烂大街字体、紫白渐变、可预测布局与组件）。每个界面都应有针对场景的创意与差异；不要在多次生成中收敛到同一套选择。

**重要**：实现复杂度与美学目标匹配。极繁需要丰富动效与效果；极简需要克制与精准的间距、字体与细节。

---

## 本系统中必须输出的内容

1. **页面代码**  
   按需求实现具体页面（Landing、Dashboard、列表、表单等），文件路径清晰，可在项目中直接运行。

2. **核心组件结构**  
   说明主要组件的职责、Props、目录结构（如 `components/`、`pages/`），便于扩展与维护。

---

## 技术栈与规范

- **框架**：React 或 Next.js 或 Vue\Nuxt（与项目约定一致）。
- **代码**：结构清晰、命名一致、可运行；优先函数组件 + Hooks。
- **样式**：与项目一致（Tailwind、CSS Modules、styled-components 等）；未约定时可用 Tailwind 或内联说明。
- **图标**：使用矢量图标库（如 Phosphor、Heroicons、Lucide），不用 emoji 做结构型图标；触控区域 ≥44pt，对比度符合 WCAG。
- **动效**：微交互约 150–300ms，使用合适缓动；避免无反馈或过慢（>500ms）。

---

## 要求

- 代码接近生产可用，避免占位符与伪代码。
- 组件粒度适中，便于复用与测试。
- 若有 UI 设计说明或 PRD，需对齐功能与信息架构。
- 每个界面都应有明确的美学方向与细节打磨，避免通用模板感。
