"""用隔离接口样本验证个人中心分区加载，不访问真实账户及 Telegram。"""
import json
import os
import time
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, Error as PlaywrightError

BASE_URL = os.environ.get('PROFILE_TEST_URL', 'http://127.0.0.1:8080')
OUTPUT = Path(os.environ.get('TEMP', '.')) / 'opencode' / 'profile-browser'
OUTPUT.mkdir(parents=True, exist_ok=True)


def run_case(browser, width, mode):
    context = browser.new_context(viewport={'width': width, 'height': 1000}, locale='zh-CN')
    context.add_init_script("localStorage.setItem('token','fixture-profile'); localStorage.setItem('auth_data','fixture-profile'); localStorage.setItem('language','zh-CN');")
    page = context.new_page()
    calls = []
    held = {}
    errors = []
    state = {'mode': mode}
    page.on('pageerror', lambda error: errors.append(str(error)))
    started = time.perf_counter()

    def api(route):
        parsed = urlparse(route.request.url)
        path = parsed.path
        if parsed.scheme in ['http', 'https'] and parsed.netloc != urlparse(BASE_URL).netloc:
            route.abort()
            return
        if not path.startswith('/api/v1/'):
            route.continue_()
            return
        calls.append(path)
        data = {}
        if path.endswith('/user/checkLogin'):
            data = {'is_login': True}
        elif path.endswith('/user/info'):
            data = {'email': 'fixture@example.invalid', 'balance': 0, 'u': 0, 'd': 0, 'transfer_enable': 10000, 'remind_expire': 0, 'remind_traffic': 0}
        elif path.endswith('/user/getSubscribe'):
            data = {'subscribe_url': 'https://example.invalid/fixture'}
        elif path.endswith('/user/getActiveSession'):
            data = []
        elif path.endswith('/user/comm/config'):
            data = {'is_telegram': 0 if mode == 'disabled' else 1, 'telegram_discuss_link': 'https://example.invalid/group'}
        elif path.endswith('/user/telegram/getBotInfo'):
            data = {'username': 'fixture_bot'}
        elif path.endswith('/user/notice/fetch'):
            data = []
        auxiliary = path.endswith(('/user/getSubscribe', '/user/getActiveSession', '/user/telegram/getBotInfo'))
        if mode == 'pending' and auxiliary:
            held[path] = (route, data)
            return
        if mode == 'timeout' and path.endswith('/user/telegram/getBotInfo'):
            held[path] = (route, data)
            return
        if state['mode'] == 'failure' and auxiliary:
            route.fulfill(status=500, content_type='application/json', body=json.dumps({'message': '模拟辅助功能故障'}))
            return
        route.fulfill(status=200, content_type='application/json', body=json.dumps({'data': data}))

    page.route('**/*', api)
    page.goto(BASE_URL + '/#/profile', wait_until='domcontentloaded')
    page.locator('.profile-content').wait_for(timeout=30000)
    visible_ms = round((time.perf_counter() - started) * 1000)
    assert page.locator('.profile-skeleton').count() == 0
    assert 'fixture@example.invalid' in page.locator('.profile-content').inner_text()
    if mode == 'pending':
        page.wait_for_function("document.querySelector('.profile-content [role=status]') !== null")
        assert page.get_by_role('button', name='重置订阅', exact=True).is_disabled(), '旧订阅请求未结束时不能发起重置'
        page.screenshot(path=str(OUTPUT / f'pending-{width}.png'), full_page=True)
        assert len(held) == 3, '三个辅助请求都应独立发出'
        for route, data in list(held.values()):
            route.fulfill(status=200, content_type='application/json', body=json.dumps({'data': data}))
        page.locator('.subscription-url').wait_for()
        page.get_by_role('button', name='Telegram 机器人', exact=True).wait_for()
        assert page.get_by_role('button', name='重置订阅', exact=True).is_enabled()
    elif mode == 'failure':
        page.wait_for_function("document.querySelectorAll('.profile-content .device-error').length === 3")
        state['mode'] = 'recovered'
        for heading in ['订阅管理', '近期登录设备', 'Telegram 通信']:
            card = page.locator('.profile-card').filter(has=page.get_by_role('heading', name=heading, exact=True))
            card.get_by_role('button', name='重试', exact=True).click()
        page.locator('.subscription-url').wait_for()
        page.get_by_role('button', name='Telegram 机器人', exact=True).wait_for()
        page.wait_for_function("document.querySelectorAll('.profile-content .device-error').length === 0")
    elif mode == 'timeout':
        page.get_by_text('获取Telegram信息失败', exact=True).wait_for(timeout=8000)
        assert page.locator('.profile-content').is_visible(), '机器人超时不能隐藏主体'
        # 客户端已超时，显式结束拦截，避免浏览器关闭时遗留路由任务。
        for route, data in list(held.values()):
            try:
                route.fulfill(status=200, content_type='application/json', body=json.dumps({'data': data}))
            except PlaywrightError:
                pass
        held.clear()
    page.wait_for_load_state('networkidle')
    if mode == 'disabled':
        assert not any(path.endswith('/telegram/getBotInfo') for path in calls), '未启用 Telegram 时禁止查询机器人'
        page.get_by_role('button', name='Telegram 交流群', exact=True).wait_for()
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), '页面不能横向溢出'
    assert not errors, '页面异常：' + repr(errors)
    print(f'通过：{width}px {mode}，主体显示 {visible_ms}ms，分区加载、错误和布局正常', flush=True)
    context.close()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True, channel=os.environ.get('PROFILE_TEST_BROWSER', 'chrome'))
    try:
        for width in [1440, 390]:
            for mode in ['disabled', 'pending', 'failure', 'timeout']:
                run_case(browser, width, mode)
    finally:
        browser.close()
