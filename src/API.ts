export class API {
    static json<T>(url: string): Promise<T> {
        return new Promise((resolve, reject) => {
            const fail = () => reject(new Error('順位表の通信に失敗しました'));
            GM_xmlhttpRequest({method: 'GET', url, timeout: 30000, onerror: fail, onabort: fail, ontimeout: fail,
                onload(response) {
                    if (response.status < 200 || response.status >= 300) {
                        reject(new Error('HTTP ' + response.status));
                        return;
                    }
                    try { resolve(JSON.parse(response.responseText)); }
                    catch (error) { reject(error); }
                },
            });
        });
    }
}
