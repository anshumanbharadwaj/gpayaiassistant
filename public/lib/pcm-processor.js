class MunshiPCM extends AudioWorkletProcessor{
  constructor(){super();this.parts=[];this.count=0}
  process(inputs){
    const channel=inputs[0]?.[0];if(!channel)return true;
    this.parts.push(new Float32Array(channel));this.count+=channel.length;
    if(this.count>=2048){
      const combined=new Float32Array(this.count);let offset=0;
      for(const part of this.parts){combined.set(part,offset);offset+=part.length}
      this.port.postMessage(combined,[combined.buffer]);this.parts=[];this.count=0;
    }
    return true;
  }
}
registerProcessor('munshi-pcm',MunshiPCM);
