import time, urllib.request as req, urllib.parse as u, urllib.robotparser as rp
from urllib.error import HTTPError
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import threading

UA='JugestCollector/1.0'
HOSTS={'www.p-world.co.jp','www.slorepo.com','min-repo.com','ana-slo.com','slo-navi.com',
       'papimo.jp','presas.p-moba.net','www.pscube.jp','www.maruhan.co.jp','daidata.goraggio.com'}
class Deferred(Exception):
    def __init__(self,reason,seconds):
        self.seconds=seconds
        super().__init__(reason)
class Strict(req.HTTPRedirectHandler):
    def redirect_request(self,*a,**kw): return None
def clean(url):
    p=u.urlsplit(url)
    if p.scheme!='https' or p.netloc not in HOSTS or p.fragment or '\\' in url:
        raise ValueError('unexpected origin')
    return u.quote(url,safe=':/?&=%+,-_.~')
def request(url,cap):
    try:
        with req.build_opener(Strict).open(req.Request(url,headers={'User-Agent':UA}),timeout=15) as f:
            if f.status!=200:raise ValueError('partial')
            body=f.read(cap+1)
            if not 0<len(body)<=cap:raise ValueError('body limit '+str(len(body)))
            return body
    except HTTPError as e:
        if e.code==429:
            delay=e.headers.get('Retry-After','')
            from email.utils import parsedate_to_datetime
            try:sec=int(delay) if delay.isdigit() else int(parsedate_to_datetime(delay).timestamp()-time.time())
            except (ValueError,TypeError,OverflowError):sec=3600
            raise Deferred('429',max(sec,900)) from e
        if e.code in (401,403):raise Deferred(str(e.code),86400) from e
        raise
class Http:
    def __init__(self):
        self.rules={};self.next={};self.locks={h:threading.Lock() for h in HOSTS}
    def __call__(self,url,cap=4000000):
        url=clean(url)
        host=u.urlsplit(url).netloc
        with self.locks[host]:
            now=time.time()
            if self.rules.get(host,(0,))[0]<=now:
                robot=rp.RobotFileParser()
                try:robot.parse(request('https://'+host+'/robots.txt',512000).decode('utf-8-sig').splitlines())
                except HTTPError as e:
                    if e.code!=404:raise
                    robot.allow_all=True
                self.rules[host]=(now+21600,robot)
                self.next[host]=time.time()+3
            robot=self.rules[host][1]
            if not robot.can_fetch(UA,url):raise Deferred('robots disallow',86400)
            time.sleep(max(0,self.next.get(host,0)-time.time()))
            try:return request(url,cap)
            finally:self.next[host]=time.time()+max(4,robot.crawl_delay(UA) or 0)
