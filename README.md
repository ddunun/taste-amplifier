# Taste Amplifier

**生物医学科研中的选题、假说与因果推理**　·　中文 Skill　·　1.7.0-rc.1 试用版

[在线试玩](https://ddunun.github.io/taste-amplifier/v1.6/WALKTHROUGH.html) · [English README](README.en.md) · [English Walkthrough](https://ddunun.github.io/taste-amplifier/en/WALKTHROUGH.html) · [下载安装包](https://github.com/ddunun/taste-amplifier/releases/download/v1.7.0-rc.1/taste-amplifier-1.7.0-rc.1.zip) · [安装说明](#start) · [如何使用](#loop) · [理论与文献](#theory) · [反馈](https://github.com/ddunun/taste-amplifier/issues/new/choose)

组会上，一张图显示瘢痕疙瘩样本里某个基因的平均表达量比普通瘢痕高了一倍。有人提议去找调控这个基因的机制。坐在后排的同学问了一句，**“把同一类细胞放在一起比，差别还在吗？”**

这句话可能改变接下来几个月的研究方向。

我们用 *Taste* 指代科研中的这种判断力。面对一组结果，你会在哪个细节上停下来，愿意为哪个猜想花时间，又会因为什么证据放弃它？

Taste Amplifier 主要面向**生物医学科研**，也欢迎其他领域的研究者试用。如果你手头有几种解释都说得通，却拿不准下一步该比较什么，可以从这个分歧开始。

把它装进支持 Skill 的 AI 工具后，你可以带着一张图、一段结果或还没说清楚的想法来讨论。你选定方向，助手沿着这条线查原始论文和公开数据，梳理不同解释，找出值得再做的一次比较。想自己先想时，告诉它把答案留一留。

*Creativity First, Evidence Aware, Experiment Validated.*

## 一张图，两个研究方向

下面的课题和数字是为这份说明虚构的。下方“案例延伸阅读”列出了可以对照阅读的真实研究。

我们关心皮肤瘢痕中的成纤维细胞。它们参与形成组织里的胶原。[COL1A1](https://www.ncbi.nlm.nih.gov/gene/1277) 是编码Ⅰ型胶原组成链的基因之一。这里测的是它的 RNA 信号，单凭这个读数还不知道组织里沉积了多少胶原。

假设我们已经按其他特征把成纤维细胞分成甲、乙两类。普通瘢痕样本中，甲类的平均信号为 6，乙类为 1。甲类占两成，混在一起算，平均值就是 2。现在，瘢痕疙瘩样本的平均值是 4。

**如果手里只有这个 4，你会先查什么？**

<details>
<summary>先想一想，再展开看两种都算得通的解释</summary>

| 样本或假想情形 | 甲类占比 | 甲类均值 | 乙类均值 | 混合均值 |
| --- | ---: | ---: | ---: | ---: |
| 普通瘢痕，作为参照 | 20% | 6 | 1 | 2 |
| 瘢痕疙瘩，假设只有细胞构成不同 | 60% | 6 | 1 | 4 |
| 瘢痕疙瘩，假设只有甲类表达不同 | 20% | 16 | 1 | 4 |

第一种情形里，两类细胞各自的平均表达都没变。只要原本信号较高的甲类细胞占比从两成变成六成，总平均值就能翻倍。第二种情形里，细胞比例和原来一样，差异来自甲类内部。

要分清这两条路，可以先按样本列出两类细胞各占多少、各自的平均表达是多少。再把两组都按两成甲类、八成乙类重算。第一种情形会回到 2，第二种仍是 4。真实资料中两种变化也可能同时发生。

这里使用同一线性尺度上的模拟数值，每个细胞权重相同。重算回答的是均值怎样构成，不能据此断言哪种机制导致了瘢痕形成。

</details>

从“什么调高了这个基因的表达”转到“哪些细胞进入了这个平均数”，就是本项目所说的 **Jump**。有时，换个问题比再列十个候选机制更有用。助手会提出这个选择，是否转向由你决定。

**想动手算一次？** 直接[在线打开五步互动示范](https://ddunun.github.io/taste-amplifier/v1.6/WALKTHROUGH.html)（也可[离线下载完整项目](https://github.com/ddunun/taste-amplifier/archive/refs/heads/main.zip)，解压后用浏览器打开 [docs/v1.6/WALKTHROUGH.html](docs/v1.6/WALKTHROUGH.html)）。你可以自己调细胞比例，查看均值怎样变化，最后导出一页讨论记录。网页离线可用，GitHub 上直接点开 HTML 只会看到源码。

<a id="start"></a>

## 安装与第一次对话

### 1. 一键安装（推荐）

如果你的工具支持 `npx`（需 Node.js），可以在终端运行：

```sh
npx skills add ddunun/taste-amplifier -g
```

默认按工具目录安装（在 Codex 等通用环境中会放入 `~/.agents/skills/taste-amplifier`）。只在当前项目内试用时去掉 `-g`。也可以把项目地址 `https://github.com/ddunun/taste-amplifier` 直接发给你的 Agent，让它按上述结构安装。

### 2. 手动下载与复制

[精简安装包](https://github.com/ddunun/taste-amplifier/releases/download/v1.7.0-rc.1/taste-amplifier-1.7.0-rc.1.zip)里有一个 `taste-amplifier` 文件夹和许可证。复制整个文件夹，保留里面的 `SKILL.md` 和 `references`。如果下载的是完整项目，请到 `skills` 下面找同名文件夹。

以 [Codex 的个人技能目录](https://developers.openai.com/codex/skills/) 为例。

| 电脑 | 把文件夹粘贴到哪里 |
| --- | --- |
| Windows | 在文件资源管理器地址栏输入 `%USERPROFILE%\.agents\skills`，按回车 |
| macOS | 在访达按 `Command + Shift + G`，输入 `~/.agents/skills` |
| Linux | 在文件管理器地址栏输入 `~/.agents/skills` |

如果目录不存在，先在个人主目录下创建 `.agents`，再在里面创建 `skills`。已有旧版时先把旧文件夹移到技能目录外备份，避免两个版本同时出现。

### 3. 试着问第一个问题

在 Codex 新对话里输入 `$taste-amplifier`，或从技能列表选中它。使用 DSH 等其他工具时，按该工具的安装位置和菜单加载。如果列表里已有 `/taste-amplifier`，直接选它即可。

```text
我在准备组会。有一组模拟结果，瘢痕疙瘩样本中成纤维细胞的 COL1A1
平均 RNA 信号是普通瘢痕的两倍。目前只有组均值。
先别联网，也别给我候选机制。帮我画出这张图能说明什么，哪些地方要留问号。
```

如果想接着查文献，可以这样说。

```text
我想先看细胞组成。可以查公开资料，请从 GSE163973 对应的论文开始。
文中究竟比较了哪两类组织？比例的分母是什么？哪些数据可以按样本拆开？
请把论文报告的结果和你亲自算过的结果分开写。
```

找不到技能时，先看路径末尾是不是 `.agents/skills/taste-amplifier/SKILL.md`，再重启工具。日常使用无需安装编程环境，也不用在文件里填密钥。模型、联网和计算由你使用的 AI 工具提供，可能产生费用。

<a id="loop"></a>

## 一次课题讨论怎么进行

| 环节 | 在这个例子里会做什么 | 你可以这样接 |
| --- | --- | --- |
| 定问题 | 核对比较对象和读数，区分 RNA 信号、蛋白量和组织表型 | “先只谈图上测到的东西。” |
| 查文献，画关系图 | 查原文和数据说明，把细胞组成、类内均值与总均值画在一起 | “别人做过吗？把值得读的图表找出来。” |
| 推演，必要时换视角 | 假定一项保持不变，看看另一项能否单独解释结果 | “我总在想调控机制，换个角度试试。” |
| 选关键比较 | 找出不同解释各自预期的结果，核对现有数据够不够用 | “我下周要汇报，先选一张最有用的表。” |
| 更新判断 | 记录原先的预测、新证据和还没解决的分歧 | “先到这儿。给我一页组会简报。” |

第一次带着课题来，助手会先交代大致路线。中途只说“继续”，它就沿原来的方向往下做。换了问题，文献也跟着补查。只想核对一句引文时，直接贴那句话就行。

想训练自己的判断，可以在看答案前先写下最看好的解释，以及哪种结果会让自己改主意。过几天带着新结果回来，对照当时的原话看一遍。换到陌生课题时，还能不能独立发现类似的问题，才是这个项目希望长期考察的事。目前还没有验证长期学习效果。

<a id="theory"></a>

## 理论与文献

### Pearl 的因果之梯

“看见差异”“主动改变条件”“回到那个样本，设想当时条件不同”，这三种问法需要的证据各不相同。

| 层次 | 例子 |
| --- | --- |
| 观察 | 两组样本里的甲类细胞占比和类内表达各有多大差异？ |
| 干预 | 假如能主动改变细胞组成，其他细胞的表达会不会也跟着变？ |
| 反事实 | 对眼前这份样本，如果当初细胞组成不同，它今天还会呈现这么高的信号吗？ |

结构因果模型要求我们把背后的假设写出来。例如，计算时可以把甲类占比调到 20%，同时把两类均值固定住。现实中细胞会相互影响，改变组成后均值能否保持不变，恰恰需要研究。**在表格里重算一次，和在组织里改变一次，回答的是两个问题。**

本版借用 Pearl 的框架做定性推演。它不会自动建立严格的结构方程，也不能保证现有资料足以识别因果效应。

**按阅读目的选一篇**

- 想先读懂三类问题，从 Pearl 与 Mackenzie（2018）的 [*The Book of Why*](https://www.hachettebookgroup.com/titles/judea-pearl/the-book-of-why/9780465097616/) 开始。
- 想理解相关性学习的边界，读 Pearl（2018）的 [*Theoretical Impediments to Machine Learning With Seven Sparks from the Causal Revolution*](https://arxiv.org/abs/1801.04016)。
- 想看因果推理能支持哪些研究任务，读 Pearl（2019）的 [*The Seven Tools of Causal Inference, with Reflections on Machine Learning*](https://doi.org/10.1145/3241036)，*Communications of the ACM*, 62(3), 54–60。
- 想深入结构方程、干预和反事实，读 Pearl（2009）的 [*Causality: Models, Reasoning, and Inference*](https://doi.org/10.1017/CBO9780511803161)，第 2 版，Cambridge University Press。

### 其他理论怎样影响了设计

| 研究思路与出处 | 在讨论中怎么用 |
| --- | --- |
| 第一性原理 | 先回到记录本身。表达量是谁的平均值？分母是细胞、样本还是供体？这里把第一性原理用作拆解问题的习惯。 |
| 简化心理表征 · [Ho 等，2022](https://doi.org/10.1038/s41586-022-04743-9) | 先画一张只含关键变量的小图。哪些变量值得保留，取决于眼下要做的判断。这就是文中所说的稀疏世界模型。 |
| 按需建模 · [Wong 等，2025](https://arxiv.org/abs/2507.12547) | 如果问题从 RNA 转到胶原沉积，就重画关系图，补查蛋白和组织层面的证据。这里只借用建模思路。 |
| 专家的问题表征 · [Chi 等，1981](https://doi.org/10.1207/s15516709cog0502_2) | 遇到不同课题，试着先辨认共同的结构，例如总体均值掩盖了组内差异。 |
| 概念模拟 · [Trickett 与 Trafton，2007](https://doi.org/10.1080/03640210701530771) | 暂时固定类内表达，让比例变化，看看预测和直觉是否一致。 |
| 结构映射 · [Gentner，1983](https://doi.org/10.1207/s15516709cog0702_3) | 借用另一个领域的关系来提问。例如年龄标化能启发我们统一细胞构成，但细胞之间的相互作用仍要另查。 |
| 强推断 · [Platt，1964](https://doi.org/10.1126/science.146.3642.347) | 优先做能让两种解释给出不同预测的比较。 |
| 直觉与反馈 · [Kahneman 与 Klein，2009](https://doi.org/10.1037/a0016755) | 先记下预测，等结果出来再回看。反馈稀少时，凭感觉很难知道自己在哪一步判断对了。 |

这些研究给了项目设计上的启发。五步讨论流程和 Jump 的交互方式由本项目设计。

### 案例延伸阅读

[Deng 等，2021，Nature Communications](https://pubmed.ncbi.nlm.nih.gov/34140509/) 比较了瘢痕疙瘩与普通瘢痕真皮中的成纤维细胞亚群。[GEO 数据集 GSE163973](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE163973) 的研究设计栏列出每组 3 份样本。读这类研究时，记得把样本数和细胞数分开。这里仅引用研究背景和数据说明，未重算表达矩阵。上面的甲乙两类和数值都来自虚构例题。

## 文件说明

运行目录共 8 份文件（瘦身后的通用核心 + 按需加载的扩展参考）：

- [SKILL.md](skills/taste-amplifier/SKILL.md)　精简主入口，决定这轮直接回答、查资料、画模型还是邀请换视角。
- [taste-loop.md](skills/taste-amplifier/references/taste-loop.md)　五步课题讨论的具体走法，含因果推演、分叉/回退与 Jump。
- [evidence-and-tools.md](skills/taste-amplifier/references/evidence-and-tools.md)　检索预算、从结论追到原文/公开数据，以及矛盾核查与逐句核稿。
- [epistemic-rules.md](skills/taste-amplifier/references/epistemic-rules.md)　主张边界、同向幅度比较与立项/投稿前的正式审查。
- [notebook-and-privacy.md](skills/taste-amplifier/references/notebook-and-privacy.md)　何时读取/保存笔记、离线与涉密边界及接力卡。
- [lab-brief-template.md](skills/taste-amplifier/references/lab-brief-template.md)　组会一页纸四个固定栏目与示例。
- [practice-and-review.md](skills/taste-amplifier/references/practice-and-review.md)　自愿练习（渐进撤提示与立即退出）及条件性选题复盘，仅在明确要求时读取。
- [biomedicine-pack.md](skills/taste-amplifier/references/biomedicine-pack.md)　生物医学领域扩展（静默透镜、重复与脱靶审查及 GEO/SRA 口径），非生物医学课题不加载。

[课题记录模板](docs/pilot/RELAY.md)可以自己留用。研究材料的保密要求由你所在的机构和所用工具决定。请勿向未经授权的服务上传病历、身份信息或未发表数据。本项目供科研讨论使用，不能用于个人诊断或治疗决策。

## 后续计划

当前发布的是生物医学科研版 Skill。后续计划开发独立的**科研工作台**，方便围绕同一课题长期整理文献、假说和历次判断。其他学科的专门版本也在计划中。现阶段可以先试用选题、文献梳理和假说比较等功能。不同领域常用的数据库、术语和证据标准各有差异，欢迎告诉我们哪些地方还不合用。

## 反馈与参与

如果某次讨论让你改变了选题，或者助手在你还想自己思考时说得太多，欢迎用一个虚构例子在 [Discussions](https://github.com/ddunun/taste-amplifier/discussions) 交流或[写在 Issues 里](https://github.com/ddunun/taste-amplifier/issues/new/choose)。也可以下载[本地反馈表](feedback.html)，自己留一份，不会自动提交。[反馈说明](FEEDBACK.md)

<details>
<summary>维护者如何检查文件</summary>

维护者可用 Node.js 22 或更新版本运行以下检查，免 `npm install`。

```sh
npm run verify:skill
npm run test:skill
npm run sync:skill:dry
```

第三条只预览本机同步。`npm run sync:skill` 会把目标目录替换为源目录的精确副本，包括清理多余文件。执行前请核对路径并备份个人修改。自动化测试覆盖文件结构、同步和部分已知错误，模型对话表现需另行评估。

</details>

[参与开发](CONTRIBUTING.md) · [引用项目](CITATION.cff) · [Apache-2.0 许可证](LICENSE)
