// content.js

// 站点配置定义
const SITE_CONFIGS = {
  deepseek: {
    hostname: 'chat.deepseek.com',
    selectors: {
      THINK_CONTENT: '[class*="ds-think-content"]',
      MARKDOWN_BODY: '.ds-markdown'
    }
  },
  gemini: {
    hostname: 'gemini.google.com',
    selectors: {
      // 根据用户反馈和截图，Gemini 的思考过程包裹在 <model-thoughts> 标签中
      // 而普通回复是在 <message-content> 中，所以我们需要区分开
      THINK_CONTENT: 'model-thoughts', 
      MARKDOWN_BODY: null 
    }
  }
};

// 获取当前站点配置
function getCurrentSiteConfig() {
  const hostname = window.location.hostname;
  if (hostname.includes(SITE_CONFIGS.deepseek.hostname)) {
    return SITE_CONFIGS.deepseek;
  } else if (hostname.includes(SITE_CONFIGS.gemini.hostname)) {
    return SITE_CONFIGS.gemini;
  }
  return null;
}

const currentSite = getCurrentSiteConfig();
const SELECTORS = currentSite ? currentSite.selectors : {};

// 状态管理
let config = {
  apiKey: '',
  apiUrl: 'https://api.deepseek.com',
  modelName: 'deepseek-chat',
  debugMode: false
};

// 初始化配置
function initConfig() {
  chrome.storage.sync.get(['ds_apiKey', 'ds_apiUrl', 'ds_modelName', 'ds_debugMode'], (items) => {
    config.apiKey = items.ds_apiKey || '';
    config.apiUrl = items.ds_apiUrl || 'https://api.deepseek.com';
    config.modelName = items.ds_modelName || 'deepseek-chat';
    config.debugMode = items.ds_debugMode || false;
    
    log('Config loaded:', config);
  });
}

// 调试日志
function log(...args) {
  if (config.debugMode) {
    console.log('[DS-Translator]', ...args);
  }
}

// 核心功能：调用 LLM 进行总结/翻译
async function callAI(text) {
  if (!config.apiKey) {
    throw new Error('请先在插件设置中配置 API Key');
  }

  // 1. 语言检测 (简单判断)
  // 统计前100个字符中中文字符的比例
  const sample = text.substring(0, 100);
  const chineseCount = (sample.match(/[\u4e00-\u9fa5]/g) || []).length;
  const isChinese = chineseCount > 10; // 如果包含一定数量中文，认为是中文

  log('Language detection:', isChinese ? 'Chinese' : 'English/Other');

  // 2. 构建 Prompt
  let systemPrompt = "你是一个专业的 AI 思考过程分析师。";
  let userPrompt = "";

  if (isChinese) {
    // 如果是中文，只做总结
    systemPrompt += "请简要总结以下 AI 的思考过程。提取核心逻辑、关键假设和最终结论。保持简洁，使用中文回答。";
    userPrompt = `请总结以下思考内容：\n\n${text}`;
  } else {
    // 如果是英文（或其他），做总结 + 翻译
    systemPrompt += "请分析以下 AI 的思考过程。首先用中文简要总结其核心思路（Summary），然后将关键的思考步骤翻译成流畅的中文（Translation）。";
    userPrompt = `请分析并翻译以下思考内容：\n\n${text}`;
  }

  // 3. 调用 API
  try {
    const response = await fetch(`${config.apiUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model: config.modelName,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ],
        temperature: 0.3
      })
    });

    if (!response.ok) {
      const errData = await response.json();
      throw new Error(errData.error?.message || `API Error: ${response.status}`);
    }

    const data = await response.json();
    return data.choices[0].message.content;

  } catch (error) {
    log('API Call Failed:', error);
    throw error;
  }
}

// UI 构建：创建翻译卡片
function createTranslatorCard(thinkElement) {
  const card = document.createElement('div');
  card.className = 'ds-translator-card';
  
  card.innerHTML = `
    <div class="ds-translator-header">
      <div class="ds-translator-title">🤖 思考翻译官</div>
      <div class="ds-translator-actions">
        <button class="ds-btn ds-btn-primary btn-analyze">分析 & 总结</button>
        <button class="ds-btn btn-toggle-origin">显示/隐藏原文</button>
      </div>
    </div>
    <div class="ds-translator-content">
      <div class="ds-placeholder">点击上方按钮开始分析思考过程...</div>
    </div>
  `;

  // 绑定事件
  const btnAnalyze = card.querySelector('.btn-analyze');
  const btnToggle = card.querySelector('.btn-toggle-origin');
  const contentArea = card.querySelector('.ds-translator-content');

  // 分析按钮点击事件
  btnAnalyze.addEventListener('click', async () => {
    // 获取思考内容的纯文本
    // 优先获取内部 markdown 区域的文本，排除标题栏干扰
    let rawText = '';
    if (SELECTORS.MARKDOWN_BODY) {
      const markdownBody = thinkElement.querySelector(SELECTORS.MARKDOWN_BODY);
      rawText = markdownBody ? markdownBody.innerText : thinkElement.innerText;
    } else {
      rawText = thinkElement.innerText;
    }
    
    if (!rawText || rawText.trim().length < 10) {
      contentArea.innerHTML = '<div class="ds-error">思考内容太短或为空，无法分析。</div>';
      return;
    }

    // UI Loading 状态
    btnAnalyze.disabled = true;
    btnAnalyze.textContent = '分析中...';
    contentArea.innerHTML = '<div class="ds-loading">正在读取思考回路，请稍候...</div>';

    try {
      const result = await callAI(rawText);
      // 将 Markdown 换行转换为 HTML 换行 (简单处理)
      const formattedResult = result.replace(/\n/g, '<br>');
      contentArea.innerHTML = `<div class="ds-result">${formattedResult}</div>`;
      
      // 分析成功后，自动折叠原文
      thinkElement.classList.add('ds-hidden');
      
    } catch (error) {
      contentArea.innerHTML = `<div class="ds-error">分析失败: ${error.message}</div>`;
    } finally {
      btnAnalyze.disabled = false;
      btnAnalyze.textContent = '重新分析';
    }
  });

  // 切换原文显示/隐藏
  btnToggle.addEventListener('click', () => {
    thinkElement.classList.toggle('ds-hidden');
  });

  return card;
}

// 处理单个思考块
function processThinkBlock(element) {
  if (element.dataset.dsProcessed) return;

  // 检查前一个兄弟元素是否已经是卡片 (防止重复添加)
  const prev = element.previousElementSibling;
  if (prev && prev.classList.contains('ds-translator-card')) {
    return;
  }

  element.dataset.dsProcessed = "true";

  log('Found think block:', element);

  // 创建并插入卡片
  const card = createTranslatorCard(element);
  
  // 插入到思考块的前面
  element.parentNode.insertBefore(card, element);
}

// 观察者逻辑
const observer = new MutationObserver((mutations) => {
  mutations.forEach((mutation) => {
    mutation.addedNodes.forEach((node) => {
      if (node.nodeType === 1) { // Element
        // 1. 直接检查当前节点是否是思考块
        if (node.matches && node.matches(SELECTORS.THINK_CONTENT)) {
          processThinkBlock(node);
        }
        
        // 2. 检查当前节点内部是否包含思考块 (处理容器插入的情况)
        const nestedThinks = node.querySelectorAll ? node.querySelectorAll(SELECTORS.THINK_CONTENT) : [];
        nestedThinks.forEach(processThinkBlock);

        // 调试：打印新增节点的类名，帮助排查
        if (config.debugMode) {
           // console.log('Added Node:', node.className, node);
        }
      }
    });
  });
});

// 启动插件
function start() {
  if (!currentSite) {
    console.log('[DS-Translator] 当前站点不受支持，插件未启用。');
    return;
  }
  initConfig();
  
  // 监听配置变化
  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'sync') {
      initConfig();
    }
  });

  log('Plugin started, waiting for content...');

  // 启动观察者
  // 观察 body，因为 DeepSeek 是单页应用，根节点变化较多
  observer.observe(document.body, {
    childList: true,
    subtree: true
  });

  // 处理已存在的思考块 (防止插件在页面加载后才启用)
  const existingThinks = document.querySelectorAll(SELECTORS.THINK_CONTENT);
  existingThinks.forEach(processThinkBlock);
}

// 延迟启动以确保页面基本结构加载
setTimeout(start, 1000);