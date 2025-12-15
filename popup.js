document.addEventListener('DOMContentLoaded', () => {
  const apiKeyInput = document.getElementById('apiKey');
  const apiUrlInput = document.getElementById('apiUrl');
  const modelNameInput = document.getElementById('modelName');
  const debugModeInput = document.getElementById('debugMode');
  const saveBtn = document.getElementById('saveBtn');
  const status = document.getElementById('status');

  // 加载保存的设置
  chrome.storage.sync.get(
    ['ds_apiKey', 'ds_apiUrl', 'ds_modelName', 'ds_debugMode'],
    (items) => {
      if (items.ds_apiKey) apiKeyInput.value = items.ds_apiKey;
      if (items.ds_apiUrl) apiUrlInput.value = items.ds_apiUrl;
      if (items.ds_modelName) modelNameInput.value = items.ds_modelName;
      if (items.ds_debugMode) debugModeInput.checked = items.ds_debugMode;
    }
  );

  // 保存设置
  saveBtn.addEventListener('click', () => {
    const apiKey = apiKeyInput.value.trim();
    const apiUrl = apiUrlInput.value.trim() || 'https://api.deepseek.com';
    const modelName = modelNameInput.value.trim() || 'deepseek-chat';
    const debugMode = debugModeInput.checked;

    if (!apiKey) {
      status.textContent = '请输入 API Key';
      status.style.color = 'red';
      return;
    }

    chrome.storage.sync.set(
      {
        ds_apiKey: apiKey,
        ds_apiUrl: apiUrl,
        ds_modelName: modelName,
        ds_debugMode: debugMode
      },
      () => {
        status.textContent = '设置已保存！请刷新 DeepSeek 页面生效。';
        status.style.color = 'green';
        setTimeout(() => {
          status.textContent = '';
        }, 3000);
      }
    );
  });
});
