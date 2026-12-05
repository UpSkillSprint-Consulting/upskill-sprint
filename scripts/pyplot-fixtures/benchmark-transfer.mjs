// CI-only transferable echo, not a parser or workspace command.
self.onmessage=({data:{id,buffer}})=>self.postMessage({id,buffer},[buffer]);
