const vscode = require('vscode');

function activate(context) {
  let disposable = vscode.commands.registerCommand('fetchBrowser.open', async function () {
    const initialUrl = await vscode.window.showInputBox({
      prompt: '輸入要在 Codespace 內部打開的網址',
      placeHolder: 'https://www.wikipedia.org',
      value: 'https://www.wikipedia.org'
    });

    if (!initialUrl) return;

    const panel = vscode.window.createWebviewPanel(
      'fetchBrowser',
      'Fetch Browser',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true
      }
    );

    // 核心抓取與渲染函式
    async function loadUrl(targetUrl) {
      if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
        targetUrl = 'https://' + targetUrl;
      }

      panel.title = `Loading: ${targetUrl}`;
      panel.webview.html = getLoadingHtml(targetUrl);

      try {
        const response = await fetch(targetUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
          },
          redirect: 'follow'
        });

        // 取得最終重定向後的真實網址
        const finalUrl = response.url || targetUrl;
        panel.title = new URL(finalUrl).hostname;

        let html = await response.text();

        // 注入導航列、Base 標籤與點擊攔截腳本
        const injectedCode = `
          <base href="${finalUrl}">
          <style>
            #cs-proxy-bar {
              position: fixed; top: 0; left: 0; right: 0; height: 38px;
              background: #252526; color: #ccc; z-index: 2147483647;
              display: flex; align-items: center; padding: 0 10px; gap: 8px;
              border-bottom: 1px solid #3c3c3c; font-family: system-ui, sans-serif;
            }
            #cs-proxy-input {
              flex: 1; background: #3c3c3c; color: #fff; border: 1px solid #555;
              padding: 4px 8px; border-radius: 4px; font-size: 13px;
            }
            #cs-proxy-btn {
              background: #0e639c; color: white; border: none; padding: 4px 12px;
              border-radius: 4px; cursor: pointer; font-size: 13px;
            }
            #cs-proxy-btn:hover { background: #1177bb; }
            body { margin-top: 42px !important; }
          </style>
          <div id="cs-proxy-bar">
            <input id="cs-proxy-input" type="text" value="${finalUrl}" />
            <button id="cs-proxy-btn">前往</button>
          </div>
          <script>
            (function() {
              const vscode = acquireVsCodeApi();
              const input = document.getElementById('cs-proxy-input');
              const btn = document.getElementById('cs-proxy-btn');

              function navigate(url) {
                if (url) vscode.postMessage({ command: 'navigate', url: url });
              }

              btn.addEventListener('click', () => navigate(input.value));
              input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') navigate(input.value);
              });

              // 攔截網頁內所有超連結點擊
              document.addEventListener('click', (e) => {
                const anchor = e.target.closest('a');
                if (anchor && anchor.href) {
                  e.preventDefault();
                  navigate(anchor.href);
                }
              }, true);
            })();
          </script>
        `;

        if (html.includes('<head>')) {
          html = html.replace('<head>', `<head>${injectedCode}`);
        } else {
          html = injectedCode + html;
        }

        panel.webview.html = html;
      } catch (error) {
        panel.title = 'Error';
        panel.webview.html = getErrorHtml(targetUrl, error.message);
      }
    }

    // 接收來自 Webview 內部點擊或網址列的跳轉請求
    panel.webview.onDidReceiveMessage(
      message => {
        if (message.command === 'navigate') {
          loadUrl(message.url);
        }
      },
      undefined,
      context.subscriptions
    );

    // 載入初始網址
    loadUrl(initialUrl);
  });

  context.subscriptions.push(disposable);
}

function getLoadingHtml(url) {
  return `
    <body style="background:#1e1e1e;color:#ccc;font-family:system-ui;padding:2rem;">
      <h3>正在透過 Codespace 抓取網頁...</h3>
      <p style="color:#888;word-break:break-all;">${url}</p>
    </body>
  `;
}

function getErrorHtml(url, errorMsg) {
  return `
    <body style="background:#1e1e1e;color:#f48771;font-family:system-ui;padding:2rem;">
      <h3>無法載入網頁</h3>
      <p style="color:#ccc;">目標網址: ${url}</p>
      <pre style="background:#2d2d2d;padding:1rem;border-radius:4px;color:#fff;">${errorMsg}</pre>
    </body>
  `;
}

function deactivate() {}

module.exports = { activate, deactivate };
